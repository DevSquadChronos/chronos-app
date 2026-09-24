# DTT App — Agent Guidelines

Governing principles: `.ds/memory/constitution.md` (v1.3.0).
Path-scoped traps: `.ai/rules/` (read `index.md` before editing).

## Skills activation

Project skills live in `.ai/skills/` (symlinked for Claude/agents). Activate the
matching skill before editing that domain — don't wait until you're stuck:

| Skill                        | When                                                       |
| ---------------------------- | ---------------------------------------------------------- |
| `ds-electron-ipc`            | main handlers, preload bridge, `window.api`, IPC contracts |
| `ds-electron-renderer`       | anything under `src/renderer/`                             |
| `ds-electron-security-audit` | security review, new native capability, PR security pass   |

## Foundational context

`dtt-app` is an Electron desktop app with a React 19 renderer (Vite 8, Tailwind 4,
shadcn/ui). Main and preload are strict TypeScript, bundled by esbuild via `build.js`.

Follow existing conventions. Check sibling files for structure, naming, and approach
before writing new code. Prefer reuse over new components.

Do not create documentation files unless the user explicitly asks.
Do not change application dependencies without approval.
Stick to the existing directory structure.

Be concise in replies — focus on what matters.

## Commands

| Command                             | Purpose                                                         |
| ----------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                          | Vite on `DEV_SERVER_PORT` + esbuild main/preload + `electron .` |
| `pnpm build`                        | Vite → `dist/app/`, then `node build.js --prod` → `dist/*.cjs`  |
| `pnpm build-mac` / `pnpm build:mac` | Universal macOS package into `release/`                         |
| `pnpm format`                       | Prettier over the repo                                          |
| `pnpm typecheck`                    | `tsc --noEmit` over `src/`                                      |

Use **pnpm** only — never npm or yarn. No lint script today; `pnpm typecheck`, `pnpm build`
and `pnpm test` are the verification gates — esbuild and Vite strip types without checking
them, so only `pnpm typecheck` catches a type error. Format with Prettier before handoff.

## Testing

Vitest (`vitest.config.ts`, two projects): `node` for `src/main/`+`src/preload/` (mocks the
`electron` module per test), `renderer` for `src/renderer/` (jsdom, mocks `window.api`).
Tests live in `tests/`, mirroring `src/`. `pnpm test` runs once (used in `pre-push`),
`pnpm test:watch` for local development.

## Git hooks

Husky (`.husky/`, installed via `prepare`): `pre-commit` runs Prettier on staged files;
`commit-msg` prefixes the message with the Jira code found in the branch name (no-op if
the branch has none); `pre-push` runs `prettier --check`, then `pnpm typecheck`, then
`pnpm test`, then `pnpm build`.
`.prettierignore` excludes `.ds/` and `.claude/commands/` (SDD toolkit mirrors — never
reformatted) and `pnpm-lock.yaml`.

## Architecture (3 processes)

| Process  | Source                   | Bundler | Output             | Module |
| -------- | ------------------------ | ------- | ------------------ | ------ |
| main     | `src/main/main.ts`       | esbuild | `dist/main.cjs`    | CJS    |
| preload  | `src/preload/preload.ts` | esbuild | `dist/preload.cjs` | CJS    |
| renderer | `src/renderer/`          | Vite    | `dist/app/`        | ESM    |

- `package.json` is `"type": "module"` → esbuild outputs MUST keep `.cjs`
- `build.js` `define`s `process.platform`, `NODE_ENV`, `DEV_SERVER_PORT` at bundle
  time — `.env` edits need a rebuild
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
- `contracts/` — types that cross the IPC boundary (main ↔ preload ↔ renderer) only;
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

Current surface: `app:info` → `window.api.getAppInfo()`.

## Renderer conventions

- Vite root is `src/renderer/` (`index.html` there, `base: './'`)
- shadcn/ui `new-york`, **JSX not TSX** — `pnpm dlx shadcn@latest add <name>`
- Tailwind 4 via `@tailwindcss/vite`; theme in `src/renderer/styles/globals.css`
- `cn()` from `src/renderer/lib/utils.js`
- Icons: `lucide-react`. Primitives: `radix-ui`. Variants: `class-variance-authority`
- No `dangerouslySetInnerHTML` / `innerHTML` with untrusted data

## Style

Prettier: 4-space indent, single quotes, semicolons, 100 columns, no trailing commas.
No narration comments. Docblocks/JSDoc are for types only.

## Spec-driven workflow

Features go through `/ds.specify` → `/ds.plan` → `/ds.tasks` → `/ds.implement`.
Every plan includes a Constitution Check. IPC channels are documented under
`specs/<branch>/contracts/`.
