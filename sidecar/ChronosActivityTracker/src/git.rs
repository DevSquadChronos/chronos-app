use std::collections::{HashMap, HashSet};
use std::ffi::{c_char, c_void, CStr};
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};
use std::ptr::NonNull;
use std::sync::{Mutex, OnceLock};
use std::thread;

use objc2_core_foundation::{kCFRunLoopDefaultMode, CFArray, CFRetained, CFRunLoop, CFString};
use objc2_core_services::{
    kFSEventStreamCreateFlagFileEvents, kFSEventStreamCreateFlagWatchRoot,
    kFSEventStreamEventFlagItemRenamed, kFSEventStreamEventFlagKernelDropped,
    kFSEventStreamEventFlagMustScanSubDirs, kFSEventStreamEventFlagRootChanged,
    kFSEventStreamEventFlagUserDropped, kFSEventStreamEventIdSinceNow, ConstFSEventStreamRef,
    FSEventStreamCreate, FSEventStreamEventFlags, FSEventStreamEventId,
    FSEventStreamSetExclusionPaths, FSEventStreamStart,
};

#[allow(deprecated)]
use objc2_core_services::FSEventStreamScheduleWithRunLoop;

use crate::{emit, exit_when_stdin_closes, json_string};

const LATENCY_SECONDS: f64 = 1.0;

const EXCLUDED_HOME_DIRS: &[&str] = &[
    "Library",
    ".Trash",
    "OrbStack",
    ".cargo",
    ".rustup",
    ".npm",
    ".cache",
    ".pnpm-store",
];

const SCAN_SKIPPED_HOME_DIRS: &[&str] = &["Library", ".Trash"];

const PRUNED_NAMES: &[&str] = &[
    "node_modules",
    "vendor",
    ".cache",
    ".npm",
    ".pnpm-store",
    ".yarn",
    ".bun",
    ".cargo",
    ".rustup",
    ".rbenv",
    ".pyenv",
    ".nvm",
    ".asdf",
    ".sdkman",
    ".gradle",
    ".m2",
    ".cocoapods",
    ".vscode",
    ".cursor",
    ".docker",
    ".orbstack",
    "target",
    ".venv",
    "venv",
    "__pycache__",
    "Pods",
    "DerivedData",
];

const DROPPED_FLAGS: u32 = kFSEventStreamEventFlagMustScanSubDirs
    | kFSEventStreamEventFlagUserDropped
    | kFSEventStreamEventFlagKernelDropped;

/// Process-wide settings shared by the FSEvents callback and the scan threads.
struct Settings {
    home: String,
    home_dev: u64,
    skip: Vec<PathBuf>,
}

/// Lines and rescan roots derived from one FSEvents callback batch.
#[derive(Debug, Default, PartialEq)]
pub struct Batch {
    pub lines: Vec<String>,
    pub rescans: Vec<String>,
}

static SETTINGS: OnceLock<Settings> = OnceLock::new();
static ACTIVE_SCANS: Mutex<Option<HashMap<String, bool>>> = Mutex::new(None);

pub fn config_line(path: &str, scan: bool) -> String {
    format!(
        "{{\"type\":\"config\",\"path\":{},\"scan\":{}}}",
        json_string(path),
        scan
    )
}

pub fn scan_done_line(root: &str) -> String {
    format!("{{\"type\":\"scan-done\",\"root\":{}}}", json_string(root))
}

pub fn reset_line(reason: &str) -> String {
    format!("{{\"type\":\"reset\",\"reason\":{}}}", json_string(reason))
}

fn relative_to_home<'a>(home: &str, path: &'a str) -> Option<&'a str> {
    path.strip_prefix(home)?.strip_prefix('/')
}

fn is_ignored(home: &str, path: &str) -> bool {
    let Some(relative) = relative_to_home(home, path) else {
        return true;
    };

    let first = relative.split('/').next().unwrap_or("");

    if EXCLUDED_HOME_DIRS.contains(&first) {
        return true;
    }

    let outside_git = match relative.strip_prefix(".git/") {
        Some(_) => "",
        None => relative
            .find("/.git/")
            .map_or(relative, |index| &relative[..index]),
    };

    outside_git
        .split('/')
        .any(|component| PRUNED_NAMES.contains(&component))
}

fn is_config_path(path: &str) -> bool {
    let Some(index) = path.find("/.git/") else {
        return false;
    };
    let rest = &path[index + "/.git/".len()..];

    if rest == "config" {
        return true;
    }

    rest.strip_prefix("modules/")
        .and_then(|modules| modules.strip_suffix("/config"))
        .is_some_and(|name| !name.is_empty())
}

pub fn event_config_path(home: &str, path: &str, flags: FSEventStreamEventFlags) -> Option<String> {
    let path = path.trim_end_matches('/');

    if is_ignored(home, path) {
        return None;
    }

    let candidate = match path.strip_suffix("/config.lock") {
        Some(base) if flags & kFSEventStreamEventFlagItemRenamed != 0 => format!("{base}/config"),
        Some(_) => return None,
        None => path.to_string(),
    };

    is_config_path(&candidate).then_some(candidate)
}

pub fn plan_batch(home: &str, events: &[(&str, FSEventStreamEventFlags)]) -> Batch {
    let mut batch = Batch::default();
    let mut seen = HashSet::new();
    let mut reset_reasons = HashSet::new();
    let mut rescans: Vec<String> = Vec::new();

    for &(path, flags) in events {
        let path = path.trim_end_matches('/');

        if flags & kFSEventStreamEventFlagRootChanged != 0 {
            if reset_reasons.insert("root-changed") {
                batch.lines.push(reset_line("root-changed"));
            }
            rescans.push(home.to_string());
            continue;
        }

        if flags & DROPPED_FLAGS != 0 {
            if reset_reasons.insert("dropped") {
                batch.lines.push(reset_line("dropped"));
            }

            let subtree = flags & kFSEventStreamEventFlagMustScanSubDirs != 0
                && flags
                    & (kFSEventStreamEventFlagUserDropped | kFSEventStreamEventFlagKernelDropped)
                    == 0
                && relative_to_home(home, path).is_some_and(|r| !r.is_empty());

            if !subtree {
                rescans.push(home.to_string());
            } else if !is_ignored(home, path) {
                rescans.push(path.to_string());
            }
            continue;
        }

        if let Some(config) = event_config_path(home, path, flags) {
            if seen.insert(config.clone()) {
                batch.lines.push(config_line(&config, false));
            }
        }
    }

    if rescans.iter().any(|root| root == home) {
        batch.rescans.push(home.to_string());
    } else {
        for root in rescans {
            if !batch.rescans.contains(&root) {
                batch.rescans.push(root);
            }
        }
    }

    batch
}

fn is_regular_file(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_file())
}

fn is_real_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_dir())
}

fn child_dirs(dir: &Path) -> Vec<(String, PathBuf, fs::Metadata)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };

    entries
        .flatten()
        .filter_map(|entry| {
            let file_type = entry.file_type().ok()?;

            if !file_type.is_dir() {
                return None;
            }

            let name = entry.file_name().into_string().ok()?;
            let meta = entry.metadata().ok()?;

            Some((name, entry.path(), meta))
        })
        .collect()
}

fn walk_modules(modules: &Path, found: &mut dyn FnMut(&Path)) {
    let mut stack = vec![modules.to_path_buf()];

    while let Some(dir) = stack.pop() {
        for (_, path, _) in child_dirs(&dir) {
            let config = path.join("config");

            if is_regular_file(&config) {
                found(&config);

                let nested = path.join("modules");

                if is_real_dir(&nested) {
                    stack.push(nested);
                }
            } else {
                stack.push(path);
            }
        }
    }
}

fn visit_git_dir(git: &Path, found: &mut dyn FnMut(&Path)) {
    let config = git.join("config");

    if is_regular_file(&config) {
        found(&config);
    }

    let modules = git.join("modules");

    if is_real_dir(&modules) {
        walk_modules(&modules, found);
    }
}

pub fn walk(
    root: &Path,
    home: &Path,
    home_dev: u64,
    skip: &[PathBuf],
    found: &mut dyn FnMut(&Path),
) {
    let blocked: Vec<PathBuf> = SCAN_SKIPPED_HOME_DIRS
        .iter()
        .map(|name| home.join(name))
        .chain(skip.iter().cloned())
        .collect();

    let is_blocked = |path: &Path| blocked.iter().any(|b| path.starts_with(b));

    let Ok(root_meta) = fs::symlink_metadata(root) else {
        return;
    };

    if !root_meta.file_type().is_dir() || root_meta.dev() != home_dev || is_blocked(root) {
        return;
    }

    let mut stack = vec![root.to_path_buf()];

    while let Some(dir) = stack.pop() {
        for (name, path, meta) in child_dirs(&dir) {
            if name == ".git" {
                visit_git_dir(&path, found);
                continue;
            }

            if PRUNED_NAMES.contains(&name.as_str()) || meta.dev() != home_dev || is_blocked(&path)
            {
                continue;
            }

            stack.push(path);
        }
    }
}

fn scan(root: &str) {
    let Some(settings) = SETTINGS.get() else {
        return;
    };

    walk(
        Path::new(root),
        Path::new(&settings.home),
        settings.home_dev,
        &settings.skip,
        &mut |path| {
            if let Some(path) = path.to_str() {
                emit(&config_line(path, true));
            }
        },
    );
}

fn with_active_scans<R>(f: impl FnOnce(&mut HashMap<String, bool>) -> R) -> R {
    let mut guard = ACTIVE_SCANS
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());

    f(guard.get_or_insert_with(HashMap::new))
}

fn spawn_scan(root: String) {
    let already_running = with_active_scans(|active| match active.get_mut(&root) {
        Some(rerun) => {
            *rerun = true;
            true
        }
        None => {
            active.insert(root.clone(), false);
            false
        }
    });

    if already_running {
        return;
    }

    thread::spawn(move || loop {
        scan(&root);
        emit(&scan_done_line(&root));

        let rerun = with_active_scans(|active| {
            if active.get(&root) == Some(&true) {
                active.insert(root.clone(), false);
                true
            } else {
                active.remove(&root);
                false
            }
        });

        if !rerun {
            break;
        }
    });
}

pub fn is_valid_root(home: &Path, root: &Path) -> bool {
    root.is_absolute()
        && root
            .components()
            .all(|c| matches!(c, Component::RootDir | Component::Normal(_)))
        && root.starts_with(home)
}

unsafe extern "C-unwind" fn on_events(
    _stream: ConstFSEventStreamRef,
    _info: *mut c_void,
    count: usize,
    paths: NonNull<c_void>,
    flags: NonNull<FSEventStreamEventFlags>,
    _ids: NonNull<FSEventStreamEventId>,
) {
    let Some(settings) = SETTINGS.get() else {
        return;
    };

    let paths = std::slice::from_raw_parts(paths.as_ptr() as *const *const c_char, count);
    let flags = std::slice::from_raw_parts(flags.as_ptr(), count);

    let owned: Vec<(String, FSEventStreamEventFlags)> = paths
        .iter()
        .zip(flags)
        .filter(|(path, _)| !path.is_null())
        .filter_map(|(&path, &flag)| {
            CStr::from_ptr(path)
                .to_str()
                .ok()
                .map(|p| (p.to_string(), flag))
        })
        .collect();

    let events: Vec<(&str, FSEventStreamEventFlags)> =
        owned.iter().map(|(p, f)| (p.as_str(), *f)).collect();

    let batch = plan_batch(&settings.home, &events);

    for line in &batch.lines {
        emit(line);
    }

    for root in batch.rescans {
        spawn_scan(root);
    }
}

fn parse_args(args: &[String]) -> Result<(Vec<String>, Vec<PathBuf>), String> {
    let mut scans = Vec::new();
    let mut skip = Vec::new();
    let mut iter = args.iter();

    while let Some(arg) = iter.next() {
        let value = iter
            .next()
            .ok_or_else(|| format!("missing value for {arg}"))?;

        match arg.as_str() {
            "--scan" => scans.push(value.clone()),
            "--skip" => skip.push(PathBuf::from(value)),
            _ => return Err(format!("unknown option {arg}")),
        }
    }

    Ok((scans, skip))
}

fn start_stream(home: &str) {
    let watched = CFArray::from_retained_objects(&[CFString::from_str(home)]);
    let excluded: Vec<CFRetained<CFString>> = EXCLUDED_HOME_DIRS
        .iter()
        .map(|name| format!("{home}/{name}"))
        .filter(|path| Path::new(path).exists())
        .map(|path| CFString::from_str(&path))
        .collect();
    let excluded = CFArray::from_retained_objects(&excluded);

    let Some(run_loop) = CFRunLoop::current() else {
        eprintln!("[git] no current run loop");
        std::process::exit(1);
    };

    let Some(mode) = (unsafe { kCFRunLoopDefaultMode }) else {
        eprintln!("[git] default run loop mode unavailable");
        std::process::exit(1);
    };

    unsafe {
        let stream = FSEventStreamCreate(
            None,
            Some(on_events),
            std::ptr::null_mut(),
            watched.as_opaque(),
            kFSEventStreamEventIdSinceNow,
            LATENCY_SECONDS,
            kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagWatchRoot,
        );

        if stream.is_null() {
            eprintln!("[git] failed to create FSEvents stream");
            std::process::exit(1);
        }

        if !FSEventStreamSetExclusionPaths(stream, excluded.as_opaque()) {
            eprintln!("[git] failed to set exclusion paths");
        }

        #[allow(deprecated)]
        FSEventStreamScheduleWithRunLoop(stream, &run_loop, mode);

        if !FSEventStreamStart(stream) {
            eprintln!("[git] failed to start FSEvents stream");
            std::process::exit(1);
        }
    }
}

pub fn run(args: &[String]) {
    exit_when_stdin_closes();

    let (scans, skip) = match parse_args(args) {
        Ok(parsed) => parsed,
        Err(message) => {
            eprintln!("[git] {message}");
            std::process::exit(2);
        }
    };

    let home = std::env::var("HOME")
        .ok()
        .map(|h| h.trim_end_matches('/').to_string())
        .filter(|h| h.starts_with('/'));

    let Some(home) = home else {
        eprintln!("[git] HOME is not an absolute path");
        std::process::exit(1);
    };

    let Ok(home_meta) = fs::metadata(&home) else {
        eprintln!("[git] HOME is not accessible");
        std::process::exit(1);
    };

    let _ = SETTINGS.set(Settings {
        home: home.clone(),
        home_dev: home_meta.dev(),
        skip,
    });

    start_stream(&home);
    emit("{\"type\":\"ready\"}");

    for root in scans {
        if is_valid_root(Path::new(&home), Path::new(&root)) {
            spawn_scan(root);
        } else {
            eprintln!("[git] ignoring scan root outside home: {root}");
        }
    }

    CFRunLoop::run();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const HOME: &str = "/Users/ana";
    const RENAMED: u32 = kFSEventStreamEventFlagItemRenamed;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static COUNTER: AtomicUsize = AtomicUsize::new(0);
            let path = std::env::temp_dir().join(format!(
                "chronos-git-test-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::SeqCst)
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            TempDir(path.canonicalize().unwrap())
        }

        fn file(&self, relative: &str) -> PathBuf {
            let path = self.0.join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, "[core]\n").unwrap();
            path
        }

        fn dir(&self, relative: &str) -> PathBuf {
            let path = self.0.join(relative);
            fs::create_dir_all(&path).unwrap();
            path
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn found_in(home: &TempDir, skip: &[PathBuf]) -> Vec<String> {
        let dev = fs::metadata(&home.0).unwrap().dev();
        let mut found = Vec::new();

        walk(&home.0, &home.0, dev, skip, &mut |path| {
            found.push(
                path.strip_prefix(&home.0)
                    .unwrap()
                    .to_str()
                    .unwrap()
                    .to_string(),
            );
        });

        found.sort();
        found
    }

    fn event(path: &str, flags: u32) -> Option<String> {
        event_config_path(HOME, path, flags)
    }

    #[test]
    fn keeps_repository_and_submodule_configs() {
        assert_eq!(
            event("/Users/ana/code/app/.git/config", 0).as_deref(),
            Some("/Users/ana/code/app/.git/config")
        );
        assert_eq!(
            event("/Users/ana/code/app/.git/modules/lib/config", 0).as_deref(),
            Some("/Users/ana/code/app/.git/modules/lib/config")
        );
        assert_eq!(
            event(
                "/Users/ana/code/app/.git/modules/libs/a/modules/b/config",
                0
            )
            .as_deref(),
            Some("/Users/ana/code/app/.git/modules/libs/a/modules/b/config")
        );
        assert_eq!(
            event("/Users/ana/code/app/.git/modules/vendor/config", 0).as_deref(),
            Some("/Users/ana/code/app/.git/modules/vendor/config")
        );
    }

    #[test]
    fn maps_renamed_lock_to_config() {
        assert_eq!(
            event("/Users/ana/code/app/.git/config.lock", RENAMED).as_deref(),
            Some("/Users/ana/code/app/.git/config")
        );
        assert_eq!(
            event("/Users/ana/code/app/.git/modules/lib/config.lock", RENAMED).as_deref(),
            Some("/Users/ana/code/app/.git/modules/lib/config")
        );
        assert_eq!(event("/Users/ana/code/app/.git/config.lock", 0), None);
    }

    #[test]
    fn drops_unrelated_pruned_and_excluded_paths() {
        for path in [
            "/Users/ana/code/app/config",
            "/Users/ana/code/app/.git/HEAD",
            "/Users/ana/code/app/.git/modules/config",
            "/Users/ana/code/app/.gitconfig",
            "/Users/ana/code/app/node_modules/dep/.git/config",
            "/Users/ana/code/vendor/dep/.git/config",
            "/Users/ana/code/app/target/x/.git/config",
            "/Users/ana/Library/x/.git/config",
            "/Users/ana/.Trash/app/.git/config",
            "/Users/ana/OrbStack/app/.git/config",
            "/Users/bob/app/.git/config",
            "/Users/anabel/app/.git/config",
        ] {
            assert_eq!(event(path, 0), None, "{path} should be dropped");
        }
    }

    #[test]
    fn batch_dedupes_config_paths() {
        let batch = plan_batch(
            HOME,
            &[
                ("/Users/ana/app/.git/config.lock", RENAMED),
                ("/Users/ana/app/.git/config", 0),
                ("/Users/ana/app/.git/index", 0),
            ],
        );

        assert_eq!(
            batch.lines,
            vec![config_line("/Users/ana/app/.git/config", false)]
        );
        assert!(batch.rescans.is_empty());
    }

    #[test]
    fn batch_rescans_subtree_on_must_scan_sub_dirs() {
        let batch = plan_batch(
            HOME,
            &[
                ("/Users/ana/code/", kFSEventStreamEventFlagMustScanSubDirs),
                ("/Users/ana/work", kFSEventStreamEventFlagMustScanSubDirs),
            ],
        );

        assert_eq!(batch.lines, vec![reset_line("dropped")]);
        assert_eq!(batch.rescans, vec!["/Users/ana/code", "/Users/ana/work"]);
    }

    #[test]
    fn batch_rescans_home_on_kernel_drop_and_root_change() {
        let dropped = plan_batch(
            HOME,
            &[
                ("/Users/ana/code", kFSEventStreamEventFlagMustScanSubDirs),
                (
                    "/",
                    kFSEventStreamEventFlagMustScanSubDirs | kFSEventStreamEventFlagKernelDropped,
                ),
            ],
        );

        assert_eq!(dropped.lines, vec![reset_line("dropped")]);
        assert_eq!(dropped.rescans, vec![HOME]);

        let changed = plan_batch(HOME, &[(HOME, kFSEventStreamEventFlagRootChanged)]);

        assert_eq!(changed.lines, vec![reset_line("root-changed")]);
        assert_eq!(changed.rescans, vec![HOME]);
    }

    #[test]
    fn writes_lines_with_escaping() {
        assert_eq!(
            config_line("/Users/ana/a \"b\"\\c\n/.git/config", true),
            "{\"type\":\"config\",\"path\":\"/Users/ana/a \\\"b\\\"\\\\c\\u000a/.git/config\",\"scan\":true}"
        );
        assert_eq!(
            scan_done_line("/Users/ana"),
            "{\"type\":\"scan-done\",\"root\":\"/Users/ana\"}"
        );
        assert_eq!(
            reset_line("root-changed"),
            "{\"type\":\"reset\",\"reason\":\"root-changed\"}"
        );
    }

    #[test]
    fn validates_scan_roots() {
        let home = Path::new(HOME);

        assert!(is_valid_root(home, Path::new("/Users/ana")));
        assert!(is_valid_root(home, Path::new("/Users/ana/Documents")));
        assert!(!is_valid_root(home, Path::new("Documents")));
        assert!(!is_valid_root(home, Path::new("/Users/anabel")));
        assert!(!is_valid_root(home, Path::new("/Users/ana/../bob")));
        assert!(!is_valid_root(home, Path::new("/tmp")));
    }

    #[test]
    fn walk_finds_repositories_nested_repositories_and_submodules() {
        let home = TempDir::new();
        home.file("code/app/.git/config");
        home.file("code/app/.git/objects/ab/config");
        home.file("code/app/.git/modules/lib/config");
        home.file("code/app/.git/modules/lib/objects/config/x");
        home.file("code/app/.git/modules/libs/ui/config");
        home.file("code/app/.git/modules/libs/ui/modules/icons/config");
        home.file("code/app/packages/inner/.git/config");
        home.file("code/plain/README.md");

        assert_eq!(
            found_in(&home, &[]),
            vec![
                "code/app/.git/config",
                "code/app/.git/modules/lib/config",
                "code/app/.git/modules/libs/ui/config",
                "code/app/.git/modules/libs/ui/modules/icons/config",
                "code/app/packages/inner/.git/config",
            ]
        );
    }

    #[test]
    fn walk_skips_git_files_symlinks_pruned_names_and_skip_dirs() {
        let home = TempDir::new();
        let outside = TempDir::new();
        outside.file("repo/.git/config");

        home.file("code/worktree/.git");
        home.file("code/app/node_modules/dep/.git/config");
        home.file("code/rust/target/debug/.git/config");
        home.file("Library/thing/.git/config");
        home.file(".Trash/old/.git/config");
        home.file("Documents/private/.git/config");
        home.file("code/kept/.git/config");
        symlink(outside.0.join("repo"), home.0.join("code/linked")).unwrap();
        home.dir("code/symgit");
        symlink(outside.0.join("repo/.git"), home.0.join("code/symgit/.git")).unwrap();

        assert_eq!(
            found_in(&home, &[home.0.join("Documents")]),
            vec!["code/kept/.git/config"]
        );
    }

    #[test]
    fn walk_skips_symlinked_config_files() {
        let home = TempDir::new();
        let target = home.file("elsewhere.txt");
        home.dir("code/app/.git");
        symlink(&target, home.0.join("code/app/.git/config")).unwrap();

        assert!(found_in(&home, &[]).is_empty());
    }

    #[test]
    fn walk_ignores_unreadable_directories() {
        use std::os::unix::fs::PermissionsExt;

        let home = TempDir::new();
        home.file("code/locked/repo/.git/config");
        home.file("code/open/.git/config");
        let locked = home.0.join("code/locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();

        let found = found_in(&home, &[]);

        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();

        assert_eq!(found, vec!["code/open/.git/config"]);
    }
}
