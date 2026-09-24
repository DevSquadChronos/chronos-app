---
paths:
    - 'src/renderer/**/*.js'
    - 'src/renderer/**/*.jsx'
    - 'src/renderer/**/*.css'
    - 'src/renderer/**/*.html'
---

# Renderer (React + shadcn)

## No Electron / Node in the renderer

Never `import`/`require` `electron`, `fs`, `path`, or other Node builtins.
Native work goes through `window.api` only.

```jsx
// Good
const info = await window.api?.getAppInfo();

// Bad
import { ipcRenderer } from 'electron';
```

## shadcn / Tailwind conventions

- Prefer `pnpm dlx shadcn@latest add <name>` over hand-rolled primitives
- Components stay **JSX** (`"tsx": false`)
- Merge classes with `cn()` from `@/lib/utils`
- Theme tokens live in `styles/globals.css` — do not add a `tailwind.config.js`

## Keep `@` alias synced

`@` resolves to `src/` project-wide, not just `src/renderer/`. If you touch
the alias, update all five: `vite.config.js`, `tsconfig.json`,
`vitest.config.ts` (both the `node` and `renderer` test projects), `build.js`
(esbuild `alias` option), and `components.json` (`aliases.*` point at
`@/renderer/...`).

## XSS hygiene

No `dangerouslySetInnerHTML` / `innerHTML` with untrusted data. Audit `href` /
`src` for `javascript:` and unsafe schemes. Prefer native interactive elements
(`button`, `a` with real `href`) over clickable `div`s.

## Bridge typing

When adding a preload method, update the renderer-facing `window.api` types
(JSDoc or `api.d.ts`) in the same change so call sites stay honest.
