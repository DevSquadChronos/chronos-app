mod usb;

use std::io::{self, Write};
use std::thread::sleep;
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

fn main() {
    if std::env::args().nth(1).as_deref() == Some("usb") {
        usb::run();
        return;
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
