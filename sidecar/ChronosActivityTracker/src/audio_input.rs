use std::ffi::c_void;
use std::mem::size_of;
use std::ptr::NonNull;

use objc2_core_foundation::{CFRetained, CFString};

type AudioObjectID = u32;

const SYSTEM_OBJECT: AudioObjectID = 1;
const SCOPE_GLOBAL: u32 = fourcc(b"glob");
const ELEMENT_MAIN: u32 = 0;
const PROCESS_OBJECT_LIST: u32 = fourcc(b"prs#");
const PROCESS_BUNDLE_ID: u32 = fourcc(b"pbid");
const PROCESS_IS_RUNNING_INPUT: u32 = fourcc(b"piri");

const ZOOM: &[&str] = &["us.zoom.xos"];
const MICROSOFT_TEAMS: &[&str] = &["com.microsoft.teams", "com.microsoft.teams2"];
const SLACK: &[&str] = &["com.tinyspeck.slackmacgap"];
const DISCORD: &[&str] = &["com.hnc.Discord"];
const BROWSERS: &[&str] = &[
    "com.google.Chrome",
    "com.apple.Safari",
    "org.mozilla.firefox",
    "company.thebrowser.Browser",
    "com.microsoft.edgemac",
    "com.brave.Browser",
    "org.chromium.Chromium",
    "com.vivaldi.Vivaldi",
    "com.operasoftware.Opera",
];

#[repr(C)]
struct AudioObjectPropertyAddress {
    selector: u32,
    scope: u32,
    element: u32,
}

#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectGetPropertyDataSize(
        object: AudioObjectID,
        address: *const AudioObjectPropertyAddress,
        qualifier_size: u32,
        qualifier: *const c_void,
        size: *mut u32,
    ) -> i32;

    fn AudioObjectGetPropertyData(
        object: AudioObjectID,
        address: *const AudioObjectPropertyAddress,
        qualifier_size: u32,
        qualifier: *const c_void,
        size: *mut u32,
        data: *mut c_void,
    ) -> i32;
}

const fn fourcc(code: &[u8; 4]) -> u32 {
    ((code[0] as u32) << 24) | ((code[1] as u32) << 16) | ((code[2] as u32) << 8) | code[3] as u32
}

fn address(selector: u32) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress {
        selector,
        scope: SCOPE_GLOBAL,
        element: ELEMENT_MAIN,
    }
}

fn process_objects() -> Vec<AudioObjectID> {
    let property = address(PROCESS_OBJECT_LIST);
    let mut size: u32 = 0;

    let status = unsafe {
        AudioObjectGetPropertyDataSize(SYSTEM_OBJECT, &property, 0, std::ptr::null(), &mut size)
    };

    if status != 0 || size == 0 {
        return Vec::new();
    }

    let mut objects = vec![0 as AudioObjectID; size as usize / size_of::<AudioObjectID>()];
    let status = unsafe {
        AudioObjectGetPropertyData(
            SYSTEM_OBJECT,
            &property,
            0,
            std::ptr::null(),
            &mut size,
            objects.as_mut_ptr().cast(),
        )
    };

    if status != 0 {
        return Vec::new();
    }

    objects.truncate(size as usize / size_of::<AudioObjectID>());
    objects
}

fn is_running_input(object: AudioObjectID) -> bool {
    let property = address(PROCESS_IS_RUNNING_INPUT);
    let mut value: u32 = 0;
    let mut size = size_of::<u32>() as u32;

    let status = unsafe {
        AudioObjectGetPropertyData(
            object,
            &property,
            0,
            std::ptr::null(),
            &mut size,
            (&mut value as *mut u32).cast(),
        )
    };

    status == 0 && value != 0
}

fn bundle_id(object: AudioObjectID) -> Option<String> {
    let property = address(PROCESS_BUNDLE_ID);
    let mut raw: *const CFString = std::ptr::null();
    let mut size = size_of::<*const CFString>() as u32;

    let status = unsafe {
        AudioObjectGetPropertyData(
            object,
            &property,
            0,
            std::ptr::null(),
            &mut size,
            (&mut raw as *mut *const CFString).cast(),
        )
    };

    if status != 0 {
        return None;
    }

    let owned: CFRetained<CFString> = unsafe { CFRetained::from_raw(NonNull::new(raw as *mut _)?) };

    Some(owned.to_string())
}

/// CoreAudio reports some helper processes in lowercase (Arc's mic helper is
/// `company.thebrowser.browser.helper`), so bundle ids are compared ignoring ASCII case.
fn matches(bundle: &str, prefixes: &[&str]) -> bool {
    let bundle = bundle.to_ascii_lowercase();

    prefixes.iter().any(|prefix| {
        let prefix = prefix.to_ascii_lowercase();

        bundle == prefix
            || bundle
                .strip_prefix(&prefix)
                .is_some_and(|rest| rest.starts_with('.'))
    })
}

/// Maps the bundle id of an app that is capturing the microphone to the meeting app it stands for.
pub fn classify_bundle(bundle: &str) -> Option<&'static str> {
    if matches(bundle, ZOOM) {
        return Some("zoom");
    }

    if matches(bundle, MICROSOFT_TEAMS) {
        return Some("microsoft_teams");
    }

    if matches(bundle, SLACK) {
        return Some("slack_huddle");
    }

    if matches(bundle, DISCORD) {
        return Some("discord");
    }

    if matches(bundle, BROWSERS) {
        return Some("other");
    }

    None
}

/// Meeting apps that are capturing the microphone right now, each listed once. Needs macOS 14.4
/// or newer; on older systems the process list is unavailable and this stays empty.
pub fn active_input_apps() -> Vec<&'static str> {
    let mut apps: Vec<&'static str> = Vec::new();

    for object in process_objects() {
        if !is_running_input(object) {
            continue;
        }

        let Some(app) = bundle_id(object).and_then(|bundle| classify_bundle(&bundle)) else {
            continue;
        };

        if !apps.contains(&app) {
            apps.push(app);
        }
    }

    apps
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fourcc_matches_the_coreaudio_selectors() {
        assert_eq!(PROCESS_OBJECT_LIST, 0x7072_7323);
        assert_eq!(SCOPE_GLOBAL, 0x676C_6F62);
    }

    #[test]
    fn meeting_apps_are_matched_by_bundle_id() {
        assert_eq!(classify_bundle("us.zoom.xos"), Some("zoom"));
        assert_eq!(
            classify_bundle("com.microsoft.teams2"),
            Some("microsoft_teams")
        );
        assert_eq!(
            classify_bundle("com.tinyspeck.slackmacgap"),
            Some("slack_huddle")
        );
    }

    #[test]
    fn helper_processes_count_as_their_app() {
        assert_eq!(
            classify_bundle("com.tinyspeck.slackmacgap.helper.Renderer"),
            Some("slack_huddle")
        );
        assert_eq!(classify_bundle("com.google.Chrome.helper"), Some("other"));
    }

    #[test]
    fn a_browser_with_the_microphone_open_is_other() {
        assert_eq!(classify_bundle("com.google.Chrome"), Some("other"));
        assert_eq!(classify_bundle("org.mozilla.firefox"), Some("other"));
    }

    #[test]
    fn bundle_ids_match_ignoring_case() {
        assert_eq!(
            classify_bundle("company.thebrowser.browser.helper"),
            Some("other")
        );
        assert_eq!(
            classify_bundle("COM.TINYSPECK.SLACKMACGAP"),
            Some("slack_huddle")
        );
        assert_eq!(classify_bundle("US.ZOOM.XOS"), Some("zoom"));
    }

    #[test]
    fn discord_counts_as_a_meeting_app() {
        assert_eq!(classify_bundle("com.hnc.Discord"), Some("discord"));
        assert_eq!(classify_bundle("com.hnc.Discord.helper"), Some("discord"));
        assert_eq!(
            classify_bundle("com.hnc.discord.helper.renderer"),
            Some("discord")
        );
    }

    #[test]
    fn other_apps_and_lookalike_ids_are_ignored() {
        assert_eq!(classify_bundle("com.apple.VoiceMemos"), None);
        assert_eq!(classify_bundle("com.tinyspeck.slackmacgapx"), None);
        assert_eq!(classify_bundle("us.zoom.xos2"), None);
        assert_eq!(classify_bundle("company.thebrowser.browserx"), None);
        assert_eq!(classify_bundle("com.hnc.DiscordPTB"), None);
        assert_eq!(classify_bundle(""), None);
    }
}
