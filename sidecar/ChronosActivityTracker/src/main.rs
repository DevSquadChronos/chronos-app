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
            "{{\"mouseIdleMs\":{},\"keyboardIdleMs\":{},\"keystrokes\":{},\"mouseMovements\":{}}}",
            mouse_idle_ms,
            keyboard_idle_ms,
            keystroke_count(),
            mouse_movement_count()
        );
        let _ = handle.flush();
        drop(handle);

        sleep(POLL_INTERVAL);
    }
}
