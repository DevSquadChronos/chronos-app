mod git;
mod usb;

use std::io::{self, Read, Write};
use std::thread::{self, sleep};
use std::time::Duration;

use objc2_core_graphics::{CGEventSource, CGEventSourceStateID, CGEventType};

const POLL_INTERVAL: Duration = Duration::from_millis(1000);

const MOUSE_EVENT_TYPES: &[CGEventType] = &[
    CGEventType::MouseMoved,
    CGEventType::LeftMouseDown,
    CGEventType::RightMouseDown,
    CGEventType::OtherMouseDown,
    CGEventType::ScrollWheel,
];

const KEYBOARD_EVENT_TYPES: &[CGEventType] = &[CGEventType::KeyDown, CGEventType::FlagsChanged];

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

        let mut handle = stdout.lock();
        let _ = writeln!(
            handle,
            "{{\"mouseIdleMs\":{},\"keyboardIdleMs\":{}}}",
            mouse_idle_ms, keyboard_idle_ms
        );
        let _ = handle.flush();
        drop(handle);

        sleep(POLL_INTERVAL);
    }
}
