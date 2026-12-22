# DTT App — Agent Guidelines

Governing principles: `.ds/memory/constitution.md` (v1.4.0).
Path-scoped traps: `.ai/rules/` (read `index.md` before editing).

## Skills activation

Project skills live in `.ai/skills/` (symlinked for Claude/agents). Activate the
matching skill before editing that domain — don't wait until you're stuck:

| Skill                        | When                                                       |
| ---------------------------- | ---------------------------------------------------------- |
| `ds-electron-ipc`            | main handlers, preload bridge, `window.api`, IPC contracts |
| `ds-electron-renderer`       | anything under `src/renderer/`                             |
| `ds-electron-security-audit` | security review, new native capability, PR security pass   |
| `ds-translate`               | any change to `src/renderer/locales/{en,pt,es}.json`       |

## Foundational context

`chronos-app` is an Electron desktop app with a React 19 renderer (Vite 8, Tailwind 4,
shadcn/ui). Main and preload are strict TypeScript, bundled by esbuild via `build.js`.

Follow existing conventions. Check sibling files for structure, naming, and approach
before writing new code. Prefer reuse over new components.

Do not create documentation files unless the user explicitly asks.
Do not change application dependencies without approval.
Stick to the existing directory structure.

Be concise in replies — focus on what matters.

## Commands

| Command                         | Purpose                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                      | Vite on `DEV_SERVER_PORT` + `cargo build` the ChronosActivityTracker sidecar + esbuild main/preload + `electron .` |
| `pnpm build`                    | Vite → `dist/app/`, then `node build.js --prod` → `dist/*.cjs`                                                     |
| `pnpm build:mac`                | Universal macOS package into `release/`                                                                            |
| `pnpm format`                   | Prettier over the repo                                                                                             |
| `pnpm lint` / `pnpm lint:check` | ESLint with `--fix` / without fixing (fails on any error; what the hook runs)                                      |
| `pnpm typecheck`                | `tsc --noEmit` over `src/`                                                                                         |

Use **pnpm** only — never npm or yarn. `pnpm lint:check`, `pnpm typecheck`, `pnpm build` and
`pnpm test` are the verification gates — esbuild and Vite strip types without checking
them, so only `pnpm typecheck` catches a type error. Format with Prettier before handoff.

`pnpm build:mac` ad-hoc signs the app (`mac.identity: "-"`, `hardenedRuntime: false`): Electron 42
sends notifications through `UNUserNotificationCenter`, which ignores a bundle with no signature,
and electron-builder skips signing when no certificate is found. Replace both with the Developer ID
once there is one.

## Testing

Vitest (`vitest.config.ts`, two projects): `node` for `src/main/`+`src/preload/`+`src/cli/` (mocks the
`electron` module per test), `renderer` for `src/renderer/` (jsdom, mocks `window.api`).
Tests live in `tests/`, mirroring `src/`. `pnpm test` runs once (used in `pre-push`),
`pnpm test:watch` for local development, `pnpm test:coverage` for the coverage report (`coverage/`, git-ignored).
A test rendering a context provider directly reuses the `WithX` wrapper components in
`tests/renderer/test-utils/providers.jsx` (a bare test body can't call `useXState()` itself).

## Git hooks

Husky (`.husky/`, installed via `prepare`): `pre-commit` runs ESLint `--fix`, then Prettier, on staged files (a remaining lint error blocks the commit);
`commit-msg` prefixes the message with the Jira code found in the branch name (no-op if
the branch has none); `pre-push` runs `prettier --check`, then `pnpm lint:check`, then `pnpm typecheck`, then
`pnpm test`, then `pnpm build`.
`.prettierignore` excludes `.ds/` and `.claude/commands/` (SDD toolkit mirrors — never
reformatted) and `pnpm-lock.yaml`.

## Architecture (3 processes)

| Process       | Source                         | Bundler | Output                   | Module |
| ------------- | ------------------------------ | ------- | ------------------------ | ------ |
| main          | `src/main/main.ts`             | esbuild | `dist/main.cjs`          | CJS    |
| preload       | `src/preload/preload.ts`       | esbuild | `dist/preload.cjs`       | CJS    |
| about-preload | `src/preload/about-preload.ts` | esbuild | `dist/about-preload.cjs` | CJS    |
| renderer      | `src/renderer/`                | Vite    | `dist/app/`              | ESM    |
| cli           | `src/cli/index.ts`             | esbuild | `dist/cli.cjs`           | CJS    |

- `package.json` is `"type": "module"` → esbuild outputs MUST keep `.cjs`
- `build.js` `define`s `process.platform`, `NODE_ENV`, `DEV_SERVER_PORT`, `DTT_ADMIN_API_URL`,
  `SYNC_HEARTBEAT_INTERVAL_MS`, `REVERB_APP_KEY`, `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME` at
  bundle time — `.env` edits need a rebuild
- Dev loads `http://localhost:${DEV_SERVER_PORT}`; prod loads `dist/app/index.html`
  relative to `__dirname`
- Alias `@` → `src/` (project-wide) must stay synced in `vite.config.js`,
  `tsconfig.json`, `vitest.config.ts` (both projects), `build.js` (esbuild `alias`
  option), and `components.json` (`aliases.*` point at `@/renderer/...`)

`src/main/` is organized by responsibility — never cram a feature into one file:

- `ipc/` — `ipcMain.handle` registration + payload validation (glue to `services/`)
- `services/` — stateful business logic; MUST NOT import Electron UI construction APIs
  (`Tray`, `Menu`, `BrowserWindow`, `NativeImage`)
- `native/<feature>/` — Electron-native OS UI surfaces (tray, dock, notifications, global
  shortcuts). Split each feature by concern (state, view/menu construction, formatting,
  types) instead of one growing file — see `native/tray/` for the pattern
- `types/` — main-only types, one file per domain (e.g. `types/tray.ts`,
  `types/models.ts`), mirroring how `src/contracts/` is one file per domain; never
  cross to preload/renderer
- `contracts/` — types that cross a process boundary (main ↔ preload ↔ renderer, or main ↔ the `chronos` CLI process) only;
  never add a type there that nothing outside `main/` consumes
- `helpers/` — pure utilities with **zero** Electron, Node, or React dependency,
  importable from both `main/` and `renderer/`

## Electron security & IPC (NON-NEGOTIABLE)

Posture (keep):

- `contextIsolation: true`
- `nodeIntegration: false`
- `webSecurity: true` (never disable)
- `sandbox: false` today — keep the bridge minimal; prefer `sandbox: true` when
  preload only needs Electron APIs

Required pattern:

1. Main: `ipcMain.handle('domain:action', handler)` in `src/main/`
2. Preload: named method on `contextBridge.exposeInMainWorld('api', { … })`
3. Renderer: `window.api.<method>(…)` only — never import `electron`

Rules:

- Prefer `invoke`/`handle`. Justify any `send`/`on`
- Channels: `domain:action` (e.g. `app:info`)
- NEVER expose raw `ipcRenderer` or generic channel passthrough
- Push listeners: strip `IpcRendererEvent`, serializable args only, return unsubscribe
- Validate every payload in main
- Bridge values must be structured-clone safe
- Ship main + preload + renderer + `contracts/` entry in the same change
- Guard `will-navigate` / `setWindowOpenHandler`; validate before `shell.openExternal`

Current surface: `app:info` → `window.api.getAppInfo()`; `language:set` → `window.api.language.set(language)` (DTT-290: renderer pushes the chosen language — one of `SUPPORTED_LANGUAGES` from `src/contracts/language.ts`, the single source of truth shared by main `services/language` and renderer `lib/locale.js` — to main so the tray and native notifications read it; main-window sender only, strict validation, persisted file-backed in `language.json`, resolves `boolean`, calls `refreshTrayTitle()`; no `language:get`, the renderer owns the preference in `localStorage chronos-language`); `auth:sign-in` / `auth:cancel-sign-in`
→ `window.api.auth.signIn()` / `cancelSignIn()` (Sign in with Chronos, DTT-201: main opens the
browser on dtt-admin `/auth/desktop/authorize` with `state` + PKCE S256, takes the
`chronos-app://auth/callback` deep link, redeems the code at `POST /api/auth/desktop/token`; one
attempt at a time, 5-minute timeout, main-window sender only; the token, code and verifier never
reach the renderer); `sync:get-status` /
`sync:on-state-changed` → `window.api.sync.getStatus()` / `window.api.sync.onStateChanged()`;
`time-data:on-changed` → `window.api.timeData.onChanged()`;
`clock:get-now` / `clock:on-changed` → `window.api.clock.getNow()` / `onChanged()` (trusted time,
DTT-275: `{ nowMs, verified }`; accepted senders are the main window and the tray popup main frame
only; the push has no payload and fires on a material re-anchor or an OS clock change);
`target-hours:get-daily-goal` → `window.api.targetHours.getDailyGoal()` (DTT-284: the daily goal Chronos reports for the signed-in member in one organization, from `GET …/target-hours/daily-goal` (DTT-283); strict zod payload and response, an invalid answer is an `unknown_error` and never a default goal; the exact goal crosses as a fraction `goalSecondsNumerator` / `goalSecondsDenominator` plus `displayMinutes` for the label only, and the card computes progress from the fraction; the renderer keeps goals per organization, refetches on totals refresh, day change, window focus and the account-timezone midnight, and shows time worked with no goal when none is current — never an 8h guess; weekend asterisk comes from the goal's own `date`);
`tasks:set-pinned` → `window.api.tasks.setPinned()` (pin / unpin a task for today: `PUT`/`DELETE …/tasks/{id}/pin`; strict zod payload, rejects organizations missing from `isKnownOrganization()`; `404` comes back as `not_found` and the renderer drops the pin silently). `tasks:list` tasks carry `pinnedToday` (Chronos decides "today" from the member's profile timezone); a successful `tasks:list` also seeds main's per-task daily baselines (`seedDailyMs`, only tasks without one, then re-pushes the tracking state if the running task had none), so a switch resumes the logged time without the tray's own `GET …/tasks` (which can `429`, and a failed seed is never retried); `reseedDailyMs` (after a live update) never lowers a task's baseline within 2 min of a session of it closing locally (the backend lags a `202` by ~30 s, so its total would drop the time just tracked), then trusts the backend again so web edits and deletes show;
`projects:list` → `window.api.projects.list()` (live projects the member can create tasks in, including empty ones) and `tasks:create` → `window.api.tasks.create()` (creates a custom task already pinned to today; strict zod draft, known organizations only; a `422` comes back as `validation_failed` with per-field messages, read from the `data` that `api.ts` now keeps on `http-error`);
`calendar:list-events` → `window.api.calendar.listEvents()` (DTT-178: the user's timed events for the local today and tomorrow from `GET /api/calendar/events`; main drops all-day events and the Google account, keeps the served event ids for the create check and forgets them at sign-out; `connected: false` → connect prompt) and `calendar:create-event-task` → `window.api.calendar.createEventTask()` (find-or-create the event's task, `POST …/calendar/events/{id}/task`; strict zod, known organizations and served event ids only); `webApp:open-integrations` → `window.api.webApp.openIntegrations()` (Chronos Integrations page, URL built in main). Tasks carry `calendarEventId`; event tasks live in Chronos's hidden "Google Calendar" project and never show in the Projects tree or the tray menu groups;
`organizations:set-active` → `window.api.organizations.setActive()` (tells main which org
USB and git remote events belong to — no USB or repository data ever crosses into the renderer);
`git-remotes:get-status` / `git-remotes:on-status-changed` / `git-remotes:open-privacy-settings` →
`window.api.gitRemotes.*` (main window only; only the list of denied protected folders —
`documents` / `desktop` / `downloads` — crosses, and the settings URL is a main-side constant);
`timebox:create` / `timebox:update` / `timebox:remove` → `window.api.timebox.create()` / `update()` / `remove()` (DTT-220: a member's private time limit on one task, `POST`/`PATCH`/`DELETE …/tasks/{id}/timebox`; strict zod payload, whole minutes, ≤ 24h Today / ≤ 1000h All time, known organizations only; `422` → `validation_failed` with per-field messages, update `404` → `not_found`, remove `404` counts as removed) and `timebox:on-alert` → `window.api.timebox.onAlert()` (push for the in-app toast). `tasks:list` tasks carry `trackedSecondsAllTime` and `timebox`;
`track-reminder:get-settings` / `track-reminder:set-enabled` / `track-reminder:set-first-reminder-minutes` / `track-reminder:on-settings-changed` → `window.api.trackReminder.getSettings()` / `setEnabled()` / `setFirstReminderMinutes()` / `onSettingsChanged()` (DTT-282: main window only; strict `{ enabled }` / `{ minutes }` (whole number 1–120) zod payloads; errors `forbidden` / `validation_failed` / `unknown_error`; drives the "Reminders" section of the Settings dialog next to the update check — the "Remind me to track time" switch and the "Remind me after" minutes input — both optimistic and rolled back to the last confirmed value);
`tray:*` → `window.api.tray.*` (macOS tray popup only; each handler accepts the popup window as sender and nothing else; `getMenuState`, `onMenuState`, `onShown`, `setHeight`, `setFlyouts`, `signOut`, `quit`, `dismiss`). The popup shows a header card (status, ticking time, pause/resume), a flat "Recently timed" list, an "All tasks" selector (cascading side menus: project → task; the popup window widens only while they are open), Sign out and Quit; the macOS menu bar shows the white logo, transparent, no background (`src/main/assets/tray/logo*.png`) with the running-time title beside it. When the current task has a timebox (DTT-260) the title appends its countdown in ANSI gray (`ESC[1;30m` … `ESC[0m`, the only lighter tint `Tray.setTitle` parses): `+` overtime for Notify me, held at `00:00` for Notify me and pause. `services/timebox/countdown.ts` computes it with the monitor's formula; saves, removals and list refreshes call `refreshTrayTitle()` so a paused title updates too. Pause/resume/switch reuse `window.api.tracking.*`. The popup follows the app theme (`chronos-dark-mode`: `light`, `dark` or `system`; none means light) live through the `storage` event.

About window (DTT-374): Chronos > About Chronos (macOS app menu; `Help > About Chronos` on Windows and Linux) opens a frameless transparent window (`src/main/native/about/window.ts`, single instance, entry `about.html` / `components/about/AboutApp.jsx`) with the logo, version, DevSquad credit and license line. The app menu is ours (`src/main/native/app-menu/`: `menu.ts` template, `index.ts` install and `rebuildAppMenu()`, rebuilt from `language:set`); it keeps the `editMenu` / `viewMenu` / `windowMenu` roles, so any new top-level menu item goes in that template. Channels `about:get-info` / `about:open-license` / `about:open-source` / `about:set-height` → `window.api.about.getInfo()` / `openLicense()` / `openSource()` / `setHeight()` (About window main frame only; the window loads its own sandboxed `about-preload.cjs`, which exposes only `window.api.about`, so the rest of the bridge is not reachable from it; `get-info` returns `{ version, year }`, the year from trusted time; the open channels take no payload and open the fixed `https://github.com/...` urls of `src/main/constants/about.ts` with `shell.openExternal`, never a renderer value; `set-height` is a strict zod int 1–2000). The repository url comes from `package.json` `repository` through the `CHRONOS_REPOSITORY_URL` build define (`build.js` fails the build without an https github.com url), separate from the updater feed in `build.publish`; the license link is `<repository>/blob/HEAD/LICENSE`.

Sync signing: every sync request carrying tracked data (session upsert, time report, activity
report, screenshot upload) goes through `signedApi` (`src/main/services/signing/`), never plain `api`.
It adds `X-Signature` / `X-Signature-Key-Id` (HMAC-SHA256 with the per-user key from
`GET /api/auth/signing-key`). The key lives only in main, encrypted in `signing-key.dat`
(`safeStorage`; Linux `basic_text` counts as unavailable), and `clearSession()` removes it. A `409`
triggers one key refresh and resend. `400`/`409` signature rejections classify as `SIGNATURE`: the item
is kept and retried, never dropped (the time-report attempt cap skips them). Never use `401`/`403` for
them (signs the user out) — see `specs/enhancement-DTT-192/contracts/signing-http.md`.

Local row integrity: `tracking_sessions`, `tracked_time_reports`, `activities` and `screenshots`
carry an `integrity` column — an HMAC (`src/main/services/integrity/`) over the synced fields only
(`INTEGRITY_FIELDS` in `src/main/constants/integrity.ts`), keyed by a random local key in
`integrity-key.dat` (`safeStorage`, kept across sign-out). Any code that writes those fields MUST go
through `sealRow` and any read that feeds sync MUST go through `intactRows` / `verifyRow`; a row that
fails is logged as `[integrity]`, deleted (with its screenshot file) and never uploaded or retried.
Without secure storage nothing is sealed or enforced. Adding a synced column means adding it to `INTEGRITY_FIELDS`.

Local db migrations: the SQLite schema (`chronos.sqlite3`) is versioned with `PRAGMA user_version` and
migrated by `getDb()` on the first db use after launch. An app update always relaunches, so a release's
new steps run on its first start. `BASELINE_SCHEMA` (version 1, `src/main/database/migrations/index.ts`)
is frozen: every schema change is a new `MIGRATIONS` step (`{ version, statements }`, the next number,
never edit a shipped one) that keeps rows (`ALTER TABLE … ADD COLUMN`, copy into a new table and
rename), never a dropped table. Each step runs once, in a transaction that stamps its version; a failed
step rolls back and the db stays on the last version that applied, rows intact. The legacy
integrity-column and drifted-queue repairs only run for a db from before versioning. A new synced
column also goes in `INTEGRITY_FIELDS`.

Async tracking sync: the backend answers every tracked-data request with `202 Accepted` (queued, not
yet recorded; `GET /time-entries` and `/time-summary` may lag ~30 s). `202` is success even with an
empty body (`services/api.ts`). Never read server-computed fields from the upsert answer — sessions
are keyed by `client_session_id`; reconcile learns each period's entry id from `GET /time-entries`
(`matchPeriodEntries`) and waits `RECONCILE_SETTLE_MS` after the last accepted upsert. A time report
is never resent after `202`; resend only after a network failure or `5xx`. `429` is `THROTTLED`: the
item is kept and its session backs off exponentially (`services/sync/backoff.ts`), never counting
toward the time-report discard cap. Per session the upsert goes first: dependents (time report,
activity, screenshot) wait for `isSessionSynced`, upserts never overlap, and a rejected upsert purges
its queued dependents. Release this app before or with the backend change (an old app resends time
reports on `202`).

Activity raw counts (DTT-221): each activity sample also carries `keystrokes` / `mouse_movements`,
the delta since the previous sample (sidecar cumulative `CGEventSourceCounterForEventType`, drained
per sample, capped at 1,000,000; `null` when the sidecar gave no counts — never `0`). The server sums
a screenshot's window only from samples that reached it first: the capture flushes the open sample
(`reportBeforeCapture`, skipped when it covers less than one 10 s sample so it never sends a near-empty one),
the heartbeat uploads activity before screenshots, and a queued screenshot waits while
`hasPendingActivity` finds a sample of its session at or before its `captured_at`.

Meeting minutes (DTT-267): each activity sample also carries `meeting_app` — `zoom`, `microsoft_teams`,
`google_meet`, `slack_huddle`, `discord` or `other`, `null` when the minute was not in a call (never anything else: the
server answers `422` to an unknown value and the REJECTED path would drop the whole sample). The sidecar's
poll line gains `meetingApps`, from two signals merged in `src/meeting.rs`: an app capturing the microphone
(`src/audio_input.rs`, CoreAudio per-process input by bundle id, macOS 14.4+, direct framework calls, no
permission needed; ids are compared ignoring case because CoreAudio reports some helpers in lowercase, like Arc's
`company.thebrowser.browser.helper`; Slack counts as `slack_huddle`, Discord (`com.hnc.Discord`) as `discord`, a browser as `other`) and a call window title
(`CGWindowListCopyWindowInfo`: Zoom Meeting/Webinar, Teams `Meeting compact view`, a browser window on a
Google Meet tab; titles need Screen Recording permission). Slack huddles cannot be told apart by window
title, which is why the microphone signal exists. Titles never leave the sidecar: only identifiers are
emitted. `services/meeting.ts` turns the polls of a minute into one value (call seen in at least half of the
polls, the app seen most wins, ties by fixed priority). `isInMeeting()` keeps the idle prompt from raising
during a call and measures idleness from the end of the call. `meeting_app` joins the `activities` seal only
when non-null (`INTEGRITY_OPTIONAL_FIELDS`) so rows queued before the column existed stay intact;
`addLaterColumns` adds the column to an existing table instead of dropping the queue. The server counts each
sample as 60 s, so a partial sample flushed early (pause, screenshot) is overcounted like idle already is.

Today's timeline (DTT-211): `time-entries:list` merges server entries with local periods in
`services/tracking/timeline.ts` (match key `task.id` + start instant): pending/failed closed
sessions, the live session in any sync state, and closed sessions already accepted (`202`) but
not yet recorded — kept in memory (`listAwaitingRecordToday`, 10 min TTL, cleared by
`abandonTracking()`) until the server returns them. Only the current session's open row runs in
the renderer (`clientSessionId === sessionId`); any other open entry is closed at the next row.
Once one period of a closed session matches an ended server entry the session counts as
recorded: its other unmatched local periods are dropped (a web edit moves their start instants),
unless the session is still running. A closed local period that overlaps an ended server entry of
the same task is dropped too (a web edit can move its start); an overlapping entry of another task
never drops it. The settled-reconcile timer also emits `time-data:on-changed` as a fallback for the
`TimeEntryChanged` broadcast.

USB storage audit (DTT-157) lives in `src/main/services/usb/`: the sidecar binary runs a
second process in `usb` mode (`ChronosActivityTracker usb`, DiskArbitration + IOKit) whose
JSON lines feed a volume snapshot and the `usb_events` / `usb_volume_files` offline queue.
Its `403` drops USB data only — it never pauses the other queues.

Git remote audit (DTT-182) lives in `src/main/services/git-remotes/`: a third sidecar process in
`git` mode (`ChronosActivityTracker git --scan <dir> [--skip <dir>]`, FSEvents via
`objc2-core-services`) emits only `.git/config` paths; main reads and parses them, strips URL
credentials, diffs against an in-memory known state and queues `git_remote_events`. Only changes
made while monitoring runs are reported: every start (and every sidecar respawn) begins with a
silent scan of `$HOME`. Its `403` drops git remote data only. The USB and git remote settings
share one cache (`src/main/services/monitoring-settings.ts`), refreshed once per heartbeat by
`src/main/services/monitoring.ts`. The same heartbeat refreshes the screenshot settings of the running
timer's organization (`refreshScreenshotSettings`), so turning capture off or on applies within a minute.

Suspicious activity (DTT-268) lives in `src/main/services/suspicious-activity/`. It reports the two patterns
the app detects itself to `POST …/suspicious-activity-events`, through plain `api` (the route is not
signed). The other two patterns, external device and git remote, are derived by the server from the USB and
git remote reports.

- **When it runs**: only while the idle watch runs. `startIdleWatch` and `stopIdleWatch` start and stop it,
  so it follows "tracking is running".
- **`suspicious_command`**: polls `stat()` on `~/.zsh_history` and `~/.bash_history` every 5 s.
    - It diffs each read as a multiset of logical lines (SHA-256 of the line, in memory only), so zsh
      copy-rename rewrites and `SAVEHIST` trims do not re-report anything. Lines present when the watch
      starts are never reported.
    - Each new command is matched against `SUSPICIOUS_COMMAND_RULES` (`constants/suspicious-commands.ts`):
      bounded, linear regexes, with lines over 16 KiB skipped.
    - Secrets are masked to a fixed `***` (`mask.ts`) before the command is persisted.
- **`artificial_activity`**: the default sidecar line also carries cumulative `clicks` and
  `pointerX`/`pointerY` (`CGEvent::location`, no TCC permission).
    - `onActivitySample` turns them into per-second deltas, which feed `artificial.ts`.
    - `artificial.ts` keeps a 1-minute window with no keystrokes and flags pointer movement on a timer
      (tiny box or a few repeated steps), or clicks on a timer in the same spot, at most once per window.
    - A gap of more than 5 s or a `lock-screen` clears the window.
- **Queue**: rows go to `suspicious_activity_events`, which is in `INTEGRITY_FIELDS`. It is flushed after
  each insert, on the heartbeat and before sign-out.
    - `202` deletes the row; `401` calls `pauseAllSync`.
    - `403`/`404`/`422` drop the row.
    - Network errors, `429` and `5xx` keep the row for a retry.
- **Privacy**: command text never reaches logs (only the occurrence id plus the rule or outcome) and
  never crosses IPC.

Timebox (DTT-220) lives in `src/main/services/timebox/`: `listOrganizationTasks` fills an in-memory
cache, and `monitor.ts` arms one timeout to the running task's next moment (10 minutes left, then the
limit), re-evaluated on tracking changes, list refreshes, saves, `powerMonitor` resume and the local day
change. Time used is `dailyBaselineMs + session elapsed` (plus time before today for All time), the same
figure the Timer hero shows (`src/helpers/timebox.ts`). A fired moment pauses the timer when asked, shows an
OS notification with a Pause/Resume action (`native/notifications/timebox.ts`) and pushes the in-app toast,
is recorded in `timebox-notifications.json` (deleted on sign-out) so it never repeats, and is reported with
`POST …/timebox/notifications`, retried on the heartbeat. The renderer shows it in the Timer hero
(`TimeboxButton`), the Set timebox sidesheet (`TimeboxSheet`, shadcn `sheet`/`radio-group`/`checkbox`/
`toggle-group`), the Today plan row ("1h 46m / 3h") and the in-house toast stack (`ToastProvider`,
`components/toast/`), styled after `specs/feature-DTT-220/Chronos Time Tracker Timebox.html`.

Trusted time (DTT-275) lives in `src/main/services/clock/`: never read the OS clock for a "when" in
main or renderer — use `new TrustedDate()` (a `Date` subclass: `.now()` = trusted epoch ms, `.toISOString()`) or
`trustedInstant()` from `@/main/services/clock`, and `new TrustedDate()` from `@/renderer/lib/trusted-clock`
(started by `hooks/use-trusted-clock.js` in `App.jsx` and `TrayApp.jsx`; syncs through
`window.api.clock.getNow()` on start, every 60 s, on focus, visibility and `clock:on-changed`).
Durations use monotonic `performance.now()` only. `services/api.ts` feeds every response's `Date`
header to `recordServerDate()` (`header + RTT/2`, pinned to `performance.now()`; lowest RTT wins,
a fresher contradicting sample re-anchors after sleep). `clock/monitor.ts` polls every 2 s and
compares wall vs monotonic deltas: a jump ≥ 30 s is written to
`userData/clock-changes.log` (JSON lines, 256 KiB cap, one rotated `.1`; diagnostic only, never
synced or shown) and re-syncs the renderers; suspend/resume, lock and late ticks rebaseline, and
`GET /up` resyncs after resume (2/5/15/30 s) and every 5 minutes without traffic. Tracking never
pauses, warns or reports to the admin on a clock change — the change just cannot affect recorded
time. Before the first server response (offline start) trusted time falls back to the OS clock,
unverified, and the first response re-anchors it silently. Backend validation is a separate dtt-admin
contract: `specs/feature-DTT-275/contracts/clock-http.md`.

Track reminder (DTT-282) lives in `src/main/services/track-reminder/`. While signed in, with an
active organization and no session running (a paused one counts as not tracking), a 5 s poll reads the idle sidecar (shared
owners `idle-watch` / `track-reminder`). It fires after the member's `firstReminderMinutes` (default 2,
1–120) of sustained activity (input within the last 30 s, gaps of at most 60 s); screen lock, suspend
and tracking changes reset the streak, and nothing counts while the screen is locked. Rules
(`policy.ts`, constants in `constants/track-reminder.ts`): it fires once, then is disarmed; it is
re-armed when a session is paused or ends, when the member comes back after 5 minutes away
(`AWAY_MS`) or a screen lock / suspend, or when a new local day starts (state `{ day, armed }` in
`track-reminder-state.json`, deleted on sign-out); no cooldown, no daily cap. A reminder shows no
notification: it only pulls the Chronos window to the front (`pullAppToFront` in `main.ts`) and never
starts tracking. The setting lives in the backend per member (`GET`/`PATCH /api/auth/preferences`,
`track_reminder.{ enabled, first_reminder_minutes }`; `422` → `validation_failed`, nothing applied)
and is cached in `track-reminder.json` (`{ enabled, firstReminderMinutes }`, off by default like the backend, kept across
sign-out). `services/track-reminder/preferences.ts` serializes every save and pull in one queue: a
save patches the backend first and stores its answer; if the backend is unreachable (network, `5xx`,
`401`, `429`, malformed body) the change is applied locally and kept in `track-reminder-pending.json`
(deleted on sign-out) until the heartbeat, sign-in or startup sync sends it (a rejected `422` queue is
dropped and the backend values win); with nothing queued that sync pulls and replaces the local cache,
which pushes `track-reminder:on-settings-changed`. Turning it off stops the engine and releases its
sidecar owner.

CLI (DTT-255, macOS only): `chronos` drives the running app; it is not a second tracker. Commands: `status`,
`tasks`, `start`, `switch`, `pause`, `resume`, `stop`, `hours`, `entries`. There are no manual entry commands yet
(the app has no time editing). `src/cli/` (bundled by `build.js` to `dist/cli.cjs`, shipped as
`app.asar/dist/cli.cjs` with the `bin/chronos` shim in `extraResources`) runs through the app binary with
`ELECTRON_RUN_AS_NODE=1`, so it depends on the RunAsNode fuse staying on (no fuses are configured today; turning it
off breaks the CLI). It sends one JSON line to the Unix socket `<userData>/cli.sock` (`CHRONOS_CLI_SOCKET` overrides
the path; the client tries each candidate, skips dead ones, waits up to 90 s and refuses answers that are not shaped
like a `CliResponse`). `src/main/services/cli/server.ts` serves it: mode `0600`, 64 KB cap, 10 s idle and 15 s
request-line limits, at most 8 connections, half-open connections dropped at once; it never takes over a socket
another running Chronos answers on, removes only a socket it owns (same inode) on quit, and answers `quitting` once
quit has started. Trust model: any process running as the same macOS user can use the socket and act as the
signed-in member (start/stop timers, read own hours and entries), like the tray can; other users cannot. The token
never leaves main. `src/main/services/cli/commands.ts` (wired in `main.ts` with the window-bound tracking functions
as `CliDeps`, `src/main/types/cli.ts`) validates with zod and calls the same functions the window and tray use
(`startTrackedTask` / `switchTrackedTask` / `stopTrackedSession` / `pauseTrackedSession` / `resumeTrackedSession`),
so one timer runs at a time; asking for the paused task resumes it, asking for the running one changes nothing, and
`start`/`switch` need Screen Recording permission like the window (offline they use the last task list seen for the
same signed-in user). `stop`/`pause`/`resume` work with no organization loaded; everything else needs an
organization from `isKnownOrganization()` (default: the active one) and a signed-in session. `status`/`hours` show
the same numbers as the Timer page: periods in the Mac's timezone, today adds the running timer like `StatCards`,
and `status` shows the running task's total for today like the Timer hero. `entries` lists the Mac's day like
Today's timeline and merges unsynced local rows (`services/tracking/local-entries.ts`); it works offline for
today. `chronos hours` asks `time-summary` for activity with `with_activity=1`; the app's own summary call never
does. Every CLI server call passes `CLI_REQUEST_TIMEOUT_MS` (`src/main/constants/cli.ts`, with the other CLI
limits). The CLI strips terminal control characters from everything the server sends. Packaged builds link
`~/.local/bin/chronos` to the shim on start (`services/cli/install.ts`; never from a DMG or App Translocation,
never replacing a file or link the user put there); `~/.local/bin` is not on the default macOS PATH. Protocol types:
`src/contracts/cli.ts`.

Jira start link (DTT-331): `chronos-app://start-task?org=<slug>&task=<id>` starts the timer on a task, opened by the
portal's `/{org}/jira/start/{key}` page after a member clicks the link a Jira automation rule adds to a work item. It
arrives through `open-url` on macOS (also when it launches the app) and through the launch arguments and
`second-instance` on Windows and Linux. `services/jira-start-link.ts` validates it (`org` a slug, `task` 1 to 15
digits; anything else is ignored), holds a link received before `ready`, loads the organization list only for a slug
`isKnownOrganization()` does not know (with `CLI_REQUEST_TIMEOUT_MS`), then runs the same `start` as the CLI, so
switching, resuming, Screen Recording and the offline task list behave alike. A failure logs `[start-link]` and shows
a non-blocking error dialog with a translated reason; the SSO callback ignores start links. Trust model (accepted
risk): any website or app can open the link, as with any custom scheme; it can only start or switch the signed-in
member's timer on one of their own tasks, needs the org slug and task id, and the browser or OS asks before opening
the app.

## Renderer conventions

- Vite root is `src/renderer/` (`index.html` there, `base: './'`); `tray.html` is the second entry for the macOS tray popup window (`src/renderer/components/tray/`)
- shadcn/ui `new-york`, **JSX not TSX** — `pnpm dlx shadcn@latest add <name>`
- Tailwind 4 via `@tailwindcss/vite`; theme in `src/renderer/styles/globals.css`
- `cn()` from `src/renderer/lib/utils.js`
- Icons: `lucide-react`. Primitives: `radix-ui`. Variants: `class-variance-authority`
- No `dangerouslySetInnerHTML` / `innerHTML` with untrusted data
- Context files (`src/renderer/contexts/`) are shaped as: `useXState()` (plain
  hook, all internal state/effects), a bare `createContext(null)`,
  `export const XProvider = XContext.Provider` (an alias, never a wrapping
  component), and `export const useX = () => useContext(XContext)` (no throw
  guard). The render site passes `value={useXState()}` explicitly. **Trap**:
  the component rendering `<XProvider>` cannot itself consume that same
  context (directly or via a nested state hook) — the Provider isn't mounted
  yet during its own render. Give each provider a thin wrapper component so
  consumers run in a descendant
- Any live running-duration display (timer panel, tray) ticks via a
  self-rescheduling `setTimeout` phased against `runningSince`
  (`delay = 1000 - ((new TrustedDate().now() - runningSince) % 1000)`), never `setInterval`,
  with tick-effect deps limited to `status`/`runningSince` — not the whole
  snapshot — so an unrelated state push can't restart the phase
- A `selected`-driven `.focus()` effect (e.g. task rows) must skip when
  `document.activeElement` is a live text input — a filtered list can remount an
  already-selected node and steal focus from what the user is typing; reuse
  `hooks/use-focus-when-selected.js` rather than re-implementing it
- Expanded sidebar order (DTT-160): search → Today → Recently timed → Projects → Calendar
  (DTT-178); section headings share `components/sidebar/SectionHeading.jsx` (pin always a
  sibling of the row button)
- Calendar (DTT-178): `hooks/use-calendar-events.js` polls on mount, window focus, day change
  and every 15 min, keeping the last events on failure; `hooks/use-calendar-plan.js` joins
  events with tasks (`calendarEventId`), hides pinned or tracked-today events outside search,
  and turns an event into a task before start / pin / drag (drag id `calendar:<eventId>`,
  routed by the provider's `onPinAt`). Rows reuse `RecentTaskRow`
- New task (DTT-167): `components/sidebar/NewTaskDialog.jsx` is rendered once at the root of
  `Sidebar` (never inside the base/overlay asides) and driven by the workspace `newTask`
  slice; "+ New task", Enter on a search with no matches (`taskList.noMatches`) and the
  "No tasks found." line open it. shadcn `select`/`textarea` were added — the CLI
  tried to install an npm package named `cn` and import from it; always point new shadcn
  files at `@/renderer/lib/utils` and keep `package.json` unchanged
- Today plan (DTT-165): Today lists only tasks Chronos reports as `pinnedToday`; Recently
  timed leaves them out (limit applied after). Pins toggle optimistically through
  `hooks/use-task-pins.js` (one request in flight per task, last click wins). The order
  lives in `localStorage` `chronos-today-order:<slug>` (`{ day, taskIds }`, ids only) and
  starts fresh each local day; `hooks/use-day-key.js` (trusted midnight + 5 s, window focus, trusted clock sync)
  refetches the task list at the day change. Tracking changes (start, pause, resume, switch, sync state) never call `GET …/tasks` (it answers `429` under that churn): they only reload the local overlay (`tasks:local-overlay`); the list reloads on `time-data:on-changed`, the day change and an organization switch (`tasksReloadToken`). Anything that changes the list locally must update it in place (`patchTask` / `addTask`; `addTask` also leaves the empty state), since nothing refetches it. Drag uses native HTML5 DnD with Today as the
  only drop target (`hooks/use-today-drag.js`); rows animate via `hooks/use-row-flip.js`
  (skipped under reduced motion).
  Settled totals (DTT-280): the sidebar rows show `task.trackedSecondsToday` from Chronos, which
  lags a `202` by ~30 s, so `hooks/use-settled-daily.js` remembers the live total of the task
  tracking just left (switch, stop, window hide, unmount) in `localStorage`
  `chronos-settled-today:<slug>` (`{ day, byTaskId: { id: { ms, at } } }`, per local day, trusted
  for 10 minutes only) and `TimerWorkspaceProvider` shows the larger of the two. A settled total is
  dropped as soon as `trackedSecondsToday` reaches it (1 s tolerance). A task gets a 1 s floor the moment tracking starts on it; a floor of 1 s is kept all day (no 10 min window, never dropped as "caught up", because the local overlay's synthetic second would drop it early), and a paused task never reads below 1 s, so a task tracked for a split second always reads `<1m`, so a later lower server value
  (trimmed entry, integrity drop) wins at once. Any time under
  one minute reads `<1m` (`formatTaskTime`); a running row shows the `mm:ss` clock. Recently
  timed rows from an earlier day show only the day, no time.

## Localization

Every user-facing label exists in all three languages: English (`en`, the default and the fallback),
Portuguese (`pt`) and Spanish (`es`). Never add or change a label in only one of them, and never
hardcode a literal in JSX or main.

- Renderer: `t()` keys (react-i18next) in `src/renderer/locales/{en,pt,es}.json`, covering JSX text and
  `placeholder` / `aria-label` / `title` / `alt`. Dates and numbers use `localeTag()`
  (`src/renderer/lib/locale.js`). `tests/renderer/locales-parity.test.jsx` keeps the three files aligned
- Main (outside React: tray menu, tooltips, confirm dialogs, notifications, `timeboxAlertText()`):
  `translate()` from `src/main/i18n/` with `en.ts` / `pt.ts` / `es.ts`; plurals use `_one` / `_other` keys
- The language preference is `chronos-language` (`localStorage`), allow-listed in
  `SUPPORTED_LANGUAGES` and in `src/main/services/language`. Adding a language touches both
  allow-lists, the Language card in Settings, the renderer JSON and the main string table
- Tests that assert on a label cover the three languages, or go through the `WithLocale` wrapper

## Style

Prettier: 4-space indent, single quotes, semicolons, 100 columns, no trailing commas.
No narration comments. Docblocks/JSDoc are for types only.
ESLint (`eslint.config.js`, flat config, mirrors dtt-admin): braces on every control statement, blank
lines around control statements, alphabetized imports, `import type` for types. One block per area;
relaxed rules carry a reason in the config, not inline disables. typescript-eslint cannot load
TypeScript 7, so `.pnpmfile.cjs` gives it `@typescript/typescript6` — drop both once it supports TS 7.

## Spec-driven workflow

Features go through `/ds.specify` → `/ds.plan` → `/ds.tasks` → `/ds.implement`.
Every plan includes a Constitution Check. IPC channels are documented under
`specs/<branch>/contracts/`.
