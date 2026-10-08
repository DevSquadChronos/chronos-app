use std::collections::HashSet;
use std::ffi::{c_char, c_void, CStr};
use std::io::{self, Read, Write};
use std::ptr::NonNull;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;

use objc2_core_foundation::{
    kCFRunLoopDefaultMode, CFArray, CFBoolean, CFDictionary, CFNumber, CFRetained, CFRunLoop,
    CFString, CFType, CFURL, CFUUID,
};
use objc2_disk_arbitration::{
    kDADiskDescriptionDeviceInternalKey, kDADiskDescriptionDeviceModelKey,
    kDADiskDescriptionDeviceProtocolKey, kDADiskDescriptionDeviceVendorKey,
    kDADiskDescriptionMediaBSDNameKey, kDADiskDescriptionMediaSizeKey,
    kDADiskDescriptionVolumeKindKey, kDADiskDescriptionVolumeNameKey,
    kDADiskDescriptionVolumeNetworkKey, kDADiskDescriptionVolumePathKey,
    kDADiskDescriptionVolumeUUIDKey, kDADiskDescriptionWatchVolumePath, DADisk,
    DARegisterDiskAppearedCallback, DARegisterDiskDescriptionChangedCallback,
    DARegisterDiskDisappearedCallback, DASession,
};
use objc2_io_kit::{
    kIOMainPortDefault, kIORegistryIterateParents, kIORegistryIterateRecursively, kIOServicePlane,
    IOBSDNameMatching, IOObjectRelease, IORegistryEntrySearchCFProperty,
    IOServiceGetMatchingService,
};

const INITIAL_PASS_SECONDS: f64 = 1.0;
const DISK_IMAGE_MODEL: &str = "Disk Image";
const VIRTUAL_PROTOCOL: &str = "Virtual Interface";

static INITIAL_PASS: AtomicBool = AtomicBool::new(true);
static MOUNTED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

#[derive(Debug, Default, Clone, PartialEq)]
pub struct VolumeInfo {
    pub device_identifier: String,
    pub volume_path: Option<String>,
    pub volume_name: Option<String>,
    pub volume_uuid: Option<String>,
    pub vendor: Option<String>,
    pub model: Option<String>,
    pub protocol: Option<String>,
    pub vendor_id: Option<u16>,
    pub product_id: Option<u16>,
    pub capacity_bytes: Option<u64>,
    pub filesystem: Option<String>,
    pub internal: Option<bool>,
    pub network: Option<bool>,
}

pub fn is_external_storage(info: &VolumeInfo) -> bool {
    info.volume_path.is_some()
        && info.internal == Some(false)
        && info.network != Some(true)
        && info.model.as_deref() != Some(DISK_IMAGE_MODEL)
        && info.protocol.as_deref() != Some(VIRTUAL_PROTOCOL)
}

pub fn json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);

    out.push('"');

    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }

    out.push('"');
    out
}

fn json_opt_string(value: &Option<String>) -> String {
    value
        .as_deref()
        .map(json_string)
        .unwrap_or_else(|| "null".to_string())
}

fn json_opt_number<T: ToString>(value: Option<T>) -> String {
    value
        .map(|v| v.to_string())
        .unwrap_or_else(|| "null".to_string())
}

pub fn mounted_line(info: &VolumeInfo, initial: bool) -> String {
    format!(
        "{{\"type\":\"mounted\",\"initial\":{},\"deviceIdentifier\":{},\"volumePath\":{},\"volumeName\":{},\"volumeUuid\":{},\"vendor\":{},\"model\":{},\"vendorId\":{},\"productId\":{},\"capacityBytes\":{},\"filesystem\":{}}}",
        initial,
        json_string(&info.device_identifier),
        json_opt_string(&info.volume_path),
        json_opt_string(&info.volume_name),
        json_opt_string(&info.volume_uuid),
        json_opt_string(&info.vendor),
        json_opt_string(&info.model),
        json_opt_number(info.vendor_id),
        json_opt_number(info.product_id),
        json_opt_number(info.capacity_bytes),
        json_opt_string(&info.filesystem),
    )
}

pub fn unmounted_line(device_identifier: &str) -> String {
    format!(
        "{{\"type\":\"unmounted\",\"deviceIdentifier\":{}}}",
        json_string(device_identifier)
    )
}

fn emit(line: &str) {
    let stdout = io::stdout();
    let mut handle = stdout.lock();
    let _ = writeln!(handle, "{}", line);
    let _ = handle.flush();
}

unsafe fn lookup<'a>(description: &'a CFDictionary, key: &CFString) -> Option<&'a CFType> {
    let raw = description.value((key as *const CFString).cast());

    if raw.is_null() {
        return None;
    }

    Some(&*(raw as *const CFType))
}

fn clean(value: String) -> Option<String> {
    let trimmed = value.trim();

    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

unsafe fn string_value(description: &CFDictionary, key: &CFString) -> Option<String> {
    lookup(description, key)
        .and_then(|value| value.downcast_ref::<CFString>())
        .and_then(|value| clean(value.to_string()))
}

unsafe fn bool_value(description: &CFDictionary, key: &CFString) -> Option<bool> {
    lookup(description, key)
        .and_then(|value| value.downcast_ref::<CFBoolean>())
        .map(|value| value.as_bool())
}

unsafe fn number_value(description: &CFDictionary, key: &CFString) -> Option<i64> {
    lookup(description, key)
        .and_then(|value| value.downcast_ref::<CFNumber>())
        .and_then(|value| value.as_i64())
}

unsafe fn path_value(description: &CFDictionary, key: &CFString) -> Option<String> {
    lookup(description, key)
        .and_then(|value| value.downcast_ref::<CFURL>())
        .and_then(|url| url.to_file_path())
        .and_then(|path| path.to_str().map(|s| s.to_string()))
}

unsafe fn uuid_value(description: &CFDictionary, key: &CFString) -> Option<String> {
    let value = lookup(description, key)?;

    if let Some(uuid) = value.downcast_ref::<CFUUID>() {
        return CFUUID::new_string(None, Some(uuid)).and_then(|s| clean(s.to_string()));
    }

    value
        .downcast_ref::<CFString>()
        .and_then(|s| clean(s.to_string()))
}

fn usb_id(service: u32, key: &str) -> Option<u16> {
    let key = CFString::from_str(key);
    let plane = kIOServicePlane.as_ptr() as *mut [c_char; 128];

    let value: Option<CFRetained<CFType>> = unsafe {
        IORegistryEntrySearchCFProperty(
            service,
            plane,
            Some(&key),
            None,
            kIORegistryIterateRecursively | kIORegistryIterateParents,
        )
    };

    value
        .and_then(|v| v.downcast_ref::<CFNumber>().and_then(|n| n.as_i64()))
        .and_then(|n| u16::try_from(n).ok())
}

fn usb_ids(bsd_name: &CStr) -> (Option<u16>, Option<u16>) {
    unsafe {
        let matching = IOBSDNameMatching(kIOMainPortDefault, 0, bsd_name.as_ptr());
        let service = IOServiceGetMatchingService(
            kIOMainPortDefault,
            matching.map(|m| CFRetained::cast_unchecked::<CFDictionary>(m)),
        );

        if service == 0 {
            return (None, None);
        }

        let ids = (usb_id(service, "idVendor"), usb_id(service, "idProduct"));

        IOObjectRelease(service);

        ids
    }
}

unsafe fn volume_info(disk: &DADisk) -> Option<VolumeInfo> {
    let description = disk.description()?;
    let device_identifier = string_value(&description, kDADiskDescriptionMediaBSDNameKey)?;
    let bsd_name = CStr::from_ptr(disk.bsd_name());
    let (vendor_id, product_id) = usb_ids(bsd_name);

    Some(VolumeInfo {
        device_identifier,
        volume_path: path_value(&description, kDADiskDescriptionVolumePathKey),
        volume_name: string_value(&description, kDADiskDescriptionVolumeNameKey),
        volume_uuid: uuid_value(&description, kDADiskDescriptionVolumeUUIDKey),
        vendor: string_value(&description, kDADiskDescriptionDeviceVendorKey),
        model: string_value(&description, kDADiskDescriptionDeviceModelKey),
        protocol: string_value(&description, kDADiskDescriptionDeviceProtocolKey),
        vendor_id,
        product_id,
        capacity_bytes: number_value(&description, kDADiskDescriptionMediaSizeKey)
            .and_then(|n| u64::try_from(n).ok()),
        filesystem: string_value(&description, kDADiskDescriptionVolumeKindKey),
        internal: bool_value(&description, kDADiskDescriptionDeviceInternalKey),
        network: bool_value(&description, kDADiskDescriptionVolumeNetworkKey),
    })
}

unsafe fn bsd_name_of(disk: &DADisk) -> Option<String> {
    let raw = disk.bsd_name();

    if raw.is_null() {
        return None;
    }

    CStr::from_ptr(raw).to_str().ok().map(|s| s.to_string())
}

fn with_mounted<R>(f: impl FnOnce(&mut HashSet<String>) -> R) -> R {
    let mut guard = MOUNTED
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());

    f(guard.get_or_insert_with(HashSet::new))
}

fn report_mounted(info: VolumeInfo) {
    if !is_external_storage(&info) {
        return;
    }

    let newly_mounted = with_mounted(|set| set.insert(info.device_identifier.clone()));

    if newly_mounted {
        emit(&mounted_line(&info, INITIAL_PASS.load(Ordering::SeqCst)));
    }
}

fn report_unmounted(device_identifier: &str) {
    let was_mounted = with_mounted(|set| set.remove(device_identifier));

    if was_mounted {
        emit(&unmounted_line(device_identifier));
    }
}

unsafe extern "C-unwind" fn disk_appeared(disk: NonNull<DADisk>, _context: *mut c_void) {
    if let Some(info) = volume_info(disk.as_ref()) {
        report_mounted(info);
    }
}

unsafe extern "C-unwind" fn disk_changed(
    disk: NonNull<DADisk>,
    _keys: NonNull<CFArray>,
    _context: *mut c_void,
) {
    let Some(info) = volume_info(disk.as_ref()) else {
        return;
    };

    if info.volume_path.is_some() {
        report_mounted(info);
    } else {
        report_unmounted(&info.device_identifier);
    }
}

unsafe extern "C-unwind" fn disk_disappeared(disk: NonNull<DADisk>, _context: *mut c_void) {
    if let Some(name) = bsd_name_of(disk.as_ref()) {
        report_unmounted(&name);
    }
}

fn exit_when_stdin_closes() {
    thread::spawn(|| {
        let mut buffer = [0u8; 64];
        let mut stdin = io::stdin();

        loop {
            match stdin.read(&mut buffer) {
                Ok(0) | Err(_) => std::process::exit(0),
                Ok(_) => continue,
            }
        }
    });
}

pub fn run() {
    exit_when_stdin_closes();

    let Some(session) = (unsafe { DASession::new(None) }) else {
        eprintln!("[usb] failed to create DiskArbitration session");
        std::process::exit(1);
    };

    let Some(run_loop) = CFRunLoop::current() else {
        eprintln!("[usb] no current run loop");
        std::process::exit(1);
    };

    let Some(mode) = (unsafe { kCFRunLoopDefaultMode }) else {
        eprintln!("[usb] default run loop mode unavailable");
        std::process::exit(1);
    };

    unsafe {
        DARegisterDiskAppearedCallback(&session, None, Some(disk_appeared), std::ptr::null_mut());
        DARegisterDiskDescriptionChangedCallback(
            &session,
            None,
            Some(kDADiskDescriptionWatchVolumePath),
            Some(disk_changed),
            std::ptr::null_mut(),
        );
        DARegisterDiskDisappearedCallback(
            &session,
            None,
            Some(disk_disappeared),
            std::ptr::null_mut(),
        );
        session.schedule_with_run_loop(&run_loop, mode);
    }

    CFRunLoop::run_in_mode(Some(mode), INITIAL_PASS_SECONDS, false);
    INITIAL_PASS.store(false, Ordering::SeqCst);
    emit("{\"type\":\"ready\"}");

    CFRunLoop::run();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn usb_stick() -> VolumeInfo {
        VolumeInfo {
            device_identifier: "disk4s1".to_string(),
            volume_path: Some("/Volumes/KINGSTON".to_string()),
            volume_name: Some("KINGSTON".to_string()),
            protocol: Some("USB".to_string()),
            model: Some("DataTraveler 3.0".to_string()),
            internal: Some(false),
            network: Some(false),
            ..VolumeInfo::default()
        }
    }

    #[test]
    fn escapes_quotes_backslashes_and_control_characters() {
        assert_eq!(json_string("a\"b\\c"), "\"a\\\"b\\\\c\"");
        assert_eq!(json_string("line\nbreak\t"), "\"line\\u000abreak\\u0009\"");
        assert_eq!(json_string("Café 💾"), "\"Café 💾\"");
    }

    #[test]
    fn includes_usb_sd_and_thunderbolt_volumes() {
        for protocol in ["USB", "Secure Digital", "Thunderbolt"] {
            let info = VolumeInfo {
                protocol: Some(protocol.to_string()),
                ..usb_stick()
            };

            assert!(is_external_storage(&info), "{protocol} should be included");
        }
    }

    #[test]
    fn excludes_internal_network_disk_image_virtual_and_unmounted_volumes() {
        let cases = [
            VolumeInfo {
                internal: Some(true),
                ..usb_stick()
            },
            VolumeInfo {
                internal: None,
                ..usb_stick()
            },
            VolumeInfo {
                network: Some(true),
                ..usb_stick()
            },
            VolumeInfo {
                model: Some("Disk Image".to_string()),
                ..usb_stick()
            },
            VolumeInfo {
                protocol: Some("Virtual Interface".to_string()),
                ..usb_stick()
            },
            VolumeInfo {
                volume_path: None,
                ..usb_stick()
            },
        ];

        for info in cases {
            assert!(!is_external_storage(&info), "{info:?} should be excluded");
        }
    }

    #[test]
    fn writes_mounted_line_with_nulls_for_missing_details() {
        let line = mounted_line(
            &VolumeInfo {
                vendor_id: Some(2385),
                ..usb_stick()
            },
            true,
        );

        assert!(line.starts_with("{\"type\":\"mounted\",\"initial\":true,"));
        assert!(line.contains("\"deviceIdentifier\":\"disk4s1\""));
        assert!(line.contains("\"vendorId\":2385"));
        assert!(line.contains("\"productId\":null"));
        assert!(line.contains("\"volumeUuid\":null"));
    }

    #[test]
    fn writes_unmounted_line() {
        assert_eq!(
            unmounted_line("disk4s1"),
            "{\"type\":\"unmounted\",\"deviceIdentifier\":\"disk4s1\"}"
        );
    }
}
