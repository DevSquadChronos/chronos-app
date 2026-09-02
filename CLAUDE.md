# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Overview

`dtt-app` is an Electron desktop application with a React 19 renderer bundled by
Vite 8 and styled with Tailwind CSS 4. The Electron main and preload processes are TypeScript,
bundled separately by esbuild through `build.js`.

## Commands

- `pnpm dev` — Vite dev server on `DEV_SERVER_PORT` (strict) + esbuild dev bundle + `electron .`
- `pnpm build` — `vite build` (renderer to `dist/app/`) then `node build.js --prod` (main/preload to `dist/`)
- `pnpm build-mac` — `pnpm build` + `electron-builder --mac --universal` into `release/`
- `pnpm format` — Prettier over the repo

There are no tests and no lint script. Use `pnpm`, never `npm` or `yarn` (pnpm workspace + `allowBuilds`).

## Architecture

Three separate build targets, do not mix their module systems:

| Process  | Source                   | Bundler | Output             | Module |
| -------- | ------------------------ | ------- | ------------------ | ------ |
| main     | `src/main/main.ts`       | esbuild | `dist/main.cjs`    | CJS    |
| preload  | `src/preload/preload.ts` | esbuild | `dist/preload.cjs` | CJS    |
| renderer | `src/renderer/`          | Vite    | `dist/app/`        | ESM    |

- `package.json` sets `"type": "module"`, so the esbuild outputs must keep the `.cjs` extension.
- `build.js` hardcodes `process.platform`, `process.env.NODE_ENV` and `process.env.DEV_SERVER_PORT`
  at bundle time via `define`. `isDev` and the dev port in the main process are therefore decided by
  which build ran, not by runtime env — editing `.env` requires a rebuild (`pnpm dev` does it).
- Config lives in `.env` (git-ignored, template in `.env.example`). `DEV_SERVER_PORT` defaults to
  `5174` and is read in two places: `vite.config.js` via `loadEnv` (no prefix filter) and `build.js`
  via `process.loadEnvFile`, which injects it into the main bundle.
- In dev the main process loads `http://localhost:${devServerPort}`; in prod it loads
  `dist/app/index.html` relative to `__dirname`. Changing the Vite `outDir` or `base` requires
  updating `main.ts`.
- Security posture: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: false`.
  Keep it that way — expose renderer capabilities through the preload bridge, never by relaxing these.
- IPC: main registers handlers with `ipcMain.handle` (currently `app:info`). Add new channels there
  and surface them from `src/preload/preload.ts`.

## Renderer conventions

- Vite `root` is `src/renderer/`, so `index.html` lives there and asset paths are relative (`base: './'`).
- Alias `@` -> `src/renderer`, declared in **three** places that must stay in sync:
  `vite.config.js` (`resolve.alias`), `tsconfig.json` (`paths`), and `components.json` (`aliases`).
- Components are shadcn/ui, `new-york` style, **JSX not TSX** (`"tsx": false` in `components.json`).
  Add components with `pnpm dlx shadcn@latest add <name>`; they land in `src/renderer/components/ui/`.
- Tailwind 4 is configured through `@tailwindcss/vite`, with no `tailwind.config.js`. Theme lives in
  CSS variables in `src/renderer/styles/globals.css`.
- `cn()` from `src/renderer/lib/utils.js` (clsx + tailwind-merge) is the class-merging helper.
- Icons: `lucide-react`. Primitives: `radix-ui`. Variants: `class-variance-authority`.

## Style

Prettier is the source of truth: 4-space indent, single quotes, semicolons, 100 columns, no trailing
commas. Renderer code is `.jsx`/`.js`; main and preload code is `.ts` with `strict` TypeScript.
`tsconfig.json` is `noEmit` — it type-checks only, esbuild does the transpiling and does not type-check.
