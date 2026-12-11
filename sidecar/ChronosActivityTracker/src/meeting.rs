use crate::audio_input;
use objc2_core_foundation::{CFDictionary, CFNumber, CFString, CFType};
use objc2_core_graphics::{
    kCGNullWindowID, kCGWindowLayer, kCGWindowName, kCGWindowOwnerName, CGWindowListCopyWindowInfo,
    CGWindowListOption,
};

const NORMAL_WINDOW_LAYER: i64 = 0;

const BROWSERS: &[&str] = &[
    "Google Chrome",
    "Safari",
    "Firefox",
    "Arc",
    "Microsoft Edge",
    "Brave Browser",
    "Chromium",
    "Vivaldi",
    "Opera",
];

fn is_meet_code(candidate: &str) -> bool {
    let parts: Vec<&str> = candidate.split('-').collect();

    parts.len() == 3
        && [3, 4, 3].iter().zip(&parts).all(|(length, part)| {
            part.len() == *length && part.chars().all(|c| c.is_ascii_lowercase())
        })
}

fn is_google_meet_title(title: &str) -> bool {
    let rest = title
        .strip_prefix("Meet - ")
        .or_else(|| title.strip_prefix("Meet \u{2013} "));

    match rest {
        Some(rest) => is_meet_code(&rest.chars().take(12).collect::<String>()),
        None => false,
    }
}

/// Maps one window to the meeting app it shows an active call for. Owner and title never leave
/// this module: only the returned identifier is emitted.
pub fn classify(owner: &str, title: &str) -> Option<&'static str> {
    if owner == "zoom.us"
        && (title.starts_with("Zoom Meeting") || title.starts_with("Zoom Webinar"))
    {
        return Some("zoom");
    }

    if owner == "Slack" && title.starts_with("Huddle") {
        return Some("slack_huddle");
    }

    if owner.starts_with("Microsoft Teams") && title.contains("Meeting compact view") {
        return Some("microsoft_teams");
    }

    if BROWSERS.contains(&owner) && is_google_meet_title(title) {
        return Some("google_meet");
    }

    None
}

unsafe fn lookup<'a>(window: &'a CFDictionary, key: &CFString) -> Option<&'a CFType> {
    let raw = window.value((key as *const CFString).cast());

    if raw.is_null() {
        return None;
    }

    Some(&*(raw as *const CFType))
}

unsafe fn string_value(window: &CFDictionary, key: &CFString) -> Option<String> {
    lookup(window, key)
        .and_then(|value| value.downcast_ref::<CFString>())
        .map(|value| value.to_string())
}

unsafe fn is_normal_window(window: &CFDictionary) -> bool {
    lookup(window, kCGWindowLayer)
        .and_then(|value| value.downcast_ref::<CFNumber>())
        .and_then(|value| value.as_i64())
        == Some(NORMAL_WINDOW_LAYER)
}

/// Meeting apps with an active call right now, each listed once: a call window (titles are only
/// readable with Screen Recording permission) or an app capturing the microphone.
pub fn active_meeting_apps() -> Vec<&'static str> {
    let options = CGWindowListOption::OptionAll | CGWindowListOption::ExcludeDesktopElements;
    let Some(windows) = CGWindowListCopyWindowInfo(options, kCGNullWindowID) else {
        return Vec::new();
    };

    let mut apps: Vec<&'static str> = Vec::new();

    for index in 0..windows.count() {
        let app = unsafe {
            let raw = windows.value_at_index(index);

            if raw.is_null() {
                continue;
            }

            let window = &*(raw as *const CFDictionary);

            if !is_normal_window(window) {
                continue;
            }

            match (
                string_value(window, kCGWindowOwnerName),
                string_value(window, kCGWindowName),
            ) {
                (Some(owner), Some(title)) => classify(&owner, &title),
                _ => None,
            }
        };

        if let Some(app) = app {
            if !apps.contains(&app) {
                apps.push(app);
            }
        }
    }

    for app in audio_input::active_input_apps() {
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
    fn zoom_counts_only_its_meeting_window() {
        assert_eq!(classify("zoom.us", "Zoom Meeting"), Some("zoom"));
        assert_eq!(classify("zoom.us", "Zoom Webinar"), Some("zoom"));
        assert_eq!(classify("zoom.us", "Zoom Workplace"), None);
        assert_eq!(classify("zoom.us", ""), None);
    }

    #[test]
    fn slack_counts_only_a_huddle_window() {
        assert_eq!(classify("Slack", "Huddle with Ana"), Some("slack_huddle"));
        assert_eq!(classify("Slack", "general | Acme | Slack"), None);
    }

    #[test]
    fn teams_counts_only_the_call_compact_view() {
        assert_eq!(
            classify("Microsoft Teams", "Meeting compact view | Microsoft Teams"),
            Some("microsoft_teams")
        );
        assert_eq!(classify("Microsoft Teams", "Ana | Microsoft Teams"), None);
    }

    #[test]
    fn google_meet_needs_a_browser_and_a_meeting_code() {
        assert_eq!(
            classify("Google Chrome", "Meet - abc-defg-hij - Google Chrome"),
            Some("google_meet")
        );
        assert_eq!(
            classify("Safari", "Meet \u{2013} abc-defg-hij"),
            Some("google_meet")
        );
        assert_eq!(classify("Google Chrome", "Meet - Google Chrome"), None);
        assert_eq!(classify("Google Chrome", "Meet - ABC-defg-hij"), None);
        assert_eq!(classify("TextEdit", "Meet - abc-defg-hij"), None);
    }

    #[test]
    fn unrelated_windows_are_ignored() {
        assert_eq!(classify("Finder", "Documents"), None);
        assert_eq!(classify("Slack", "Zoom Meeting"), None);
    }
}
