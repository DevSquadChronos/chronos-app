mod audio_input;
mod git;
mod meeting;
mod usb;

use std::io::{self, Read, Write};
use std::thread::{self, sleep};
use std::time::Duration;

use objc2_core_graphics::{CGEvent, CGEventSource, CGEventSourceStateID, CGEventType};

const POLL_INTERVAL: Duration = Duration::from_millis(1000);

const MOUSE_EVENT_TYPES: &[CGEventType] = &[
    CGEventType::MouseMoved,
    CGEventType::LeftMouseDown,
    CGEventType::RightMouseDown,
    CGEventType::OtherMouseDown,
    CGEventType::ScrollWheel,
];

const KEYBOARD_EVENT_TYPES: &[CGEventType] = &[CGEventType::KeyDown, CGEventType::FlagsChanged];

const MOUSE_MOVEMENT_EVENT_TYPES: &[CGEventType] = &[
    CGEventType::MouseMoved,
    CGEventType::LeftMouseDragged,
    CGEventType::RightMouseDragged,
    CGEventType::OtherMouseDragged,
];

fn event_count(event_type: CGEventType) -> u64 {
    CGEventSource::counter_for_event_type(CGEventSourceStateID::CombinedSessionState, event_type)
        as u64
}

fn keystroke_count() -> u64 {
    // FlagsChanged fires on both press and release of a modifier.
    event_count(CGEventType::KeyDown) + event_count(CGEventType::FlagsChanged) / 2
}

const CLICK_EVENT_TYPES: &[CGEventType] = &[
    CGEventType::LeftMouseDown,
    CGEventType::RightMouseDown,
    CGEventType::OtherMouseDown,
];

fn click_count() -> u64 {
    CLICK_EVENT_TYPES.iter().map(|&event_type| event_count(event_type)).sum()
}

fn pointer_fields() -> String {
    match CGEvent::new(None) {
        Some(event) => {
            let point = CGEvent::location(Some(&event));

            if point.x.is_finite() && point.y.is_finite() {
                format!(",\"pointerX\":{},\"pointerY\":{}", point.x, point.y)
            } else {
                String::new()
            }
        }
        None => String::new(),
    }
}

fn mouse_movement_count() -> u64 {
    MOUSE_MOVEMENT_EVENT_TYPES.iter().map(|&event_type| event_count(event_type)).sum()
}

fn min_idle_ms(event_types: &[CGEventType]) -> u64 {
    let mut min_seconds = f64::INFINITY;

    for &event_type in event_types {
        let seconds = CGEventSource::seconds_since_last_event_type(
            CGEventSourceStateID::CombinedSessionState,
            event_type,
        );

        if seconds < min_seconds {
            min_seconds = seconds;
        }
    }

    if !min_seconds.is_finite() || min_seconds < 0.0 {
        return 0;
    }

    (min_seconds * 1000.0) as u64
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

pub fn emit(line: &str) {
    let stdout = io::stdout();
    let mut handle = stdout.lock();
    let _ = writeln!(handle, "{}", line);
    let _ = handle.flush();
}

pub fn exit_when_stdin_closes() {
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

fn main() {
    let args: Vec<String> = std::env::args().collect();

    match args.get(1).map(String::as_str) {
        Some("usb") => {
            usb::run();
            return;
        }
        Some("git") => {
            git::run(&args[2..]);
            return;
        }
        _ => {}
    }

    let stdout = io::stdout();

    loop {
        let mouse_idle_ms = min_idle_ms(MOUSE_EVENT_TYPES);
        let keyboard_idle_ms = min_idle_ms(KEYBOARD_EVENT_TYPES);

        let meeting_apps = meeting::active_meeting_apps()
            .iter()
            .map(|app| json_string(app))
            .collect::<Vec<_>>()
            .join(",");

        let mut handle = stdout.lock();
        let _ = writeln!(
            handle,
            "{{\"mouseIdleMs\":{},\"keyboardIdleMs\":{},\"keystrokes\":{},\"mouseMovements\":{},\"clicks\":{}{},\"meetingApps\":[{}]}}",
            mouse_idle_ms,
            keyboard_idle_ms,
            keystroke_count(),
            mouse_movement_count(),
            click_count(),
            pointer_fields(),
            meeting_apps
        );
        let _ = handle.flush();
        drop(handle);

        sleep(POLL_INTERVAL);
    }
}
