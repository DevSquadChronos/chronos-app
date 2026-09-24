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

## Context file shape

Every context lives in one file: a plain `useXState()` hook, a bare context,
a bare `Provider` alias, and a bare consumer hook — no wrapping component, no
throw-if-null guard.

```jsx
// Good — src/renderer/contexts/ColorSchemeProvider.jsx
export function useColorSchemeState() {
    const [dark, setDark] = useState(getInitialDark);
    // ...effects...
    return { scheme: dark ? 'dark' : 'light', toggleScheme };
}

export const ColorSchemeContext = createContext(null);
export const ColorSchemeProvider = ColorSchemeContext.Provider;
export const useColorScheme = () => useContext(ColorSchemeContext);

// Render site (App.jsx) must pass value explicitly:
<ColorSchemeProvider value={useColorSchemeState()}>...</ColorSchemeProvider>;
```

```jsx
// Bad — provider computes its own value, hook thrown if missing
export default function ColorSchemeProvider({ children }) {
    const state = useColorSchemeState();
    return <ColorSchemeContext.Provider value={state}>{children}</ColorSchemeContext.Provider>;
}
```

**Mounting-order trap**: the component that renders `<XProvider
value={useXState()}>` cannot itself call `useX()` (or any hook that calls it
internally) — the Provider isn't mounted yet during that component's own
render, so the read gets the default (`null`) and destructuring it throws.
Split into one thin component per provider so each consumer hook runs in a
child:

```jsx
// Bad — TimerWorkspaceLayer reads OrganizationsContext before OrganizationsProvider mounts
function SignedInWorkspace() {
    return (
        <OrganizationsProvider value={useOrganizationsState()}>
            <TimerWorkspaceProvider value={useTimerWorkspaceState()}>
                {/* useTimerWorkspaceState() calls useOrganizations() internally — breaks */}
                <Workspace />
            </TimerWorkspaceProvider>
        </OrganizationsProvider>
    );
}

// Good — one layer per provider
function SignedInWorkspace() {
    return (
        <OrganizationsProvider value={useOrganizationsState()}>
            <TimerWorkspaceLayer />
        </OrganizationsProvider>
    );
}

function TimerWorkspaceLayer() {
    return (
        <TimerWorkspaceProvider value={useTimerWorkspaceState()}>
            <Workspace />
        </TimerWorkspaceProvider>
    );
}
```

Tests that render a provider directly need the same treatment — reuse the
`WithX` wrapper components in `tests/renderer/test-utils/providers.jsx`
rather than rendering `<XProvider>` bare in a test body (a bare test function
can't call `useXState()` itself).

## Live ticking clocks

A running elapsed-time display (timer panel, tray title) MUST use a
self-rescheduling `setTimeout` phased against `runningSince`, not
`setInterval`:

```js
const delay = TICK_MS - ((Date.now() - runningSince) % TICK_MS);
timer = setTimeout(() => {
    tick();
    schedule();
}, delay);
```

Key the effect's dependencies to `status`/`runningSince` only — never the
whole tracking snapshot object — otherwise an unrelated snapshot push (a
background re-sync) restarts the tick's phase and the display drifts out of
sync with any other process ticking the same session (e.g. renderer vs.
tray).

## Focus-on-select guard

An effect that calls `.focus()` when a row/node becomes `selected` must
check `document.activeElement` isn't a live text input first. A filtered
list (search) can remount a previously-selected node already-`selected`,
and an unconditional `.focus()` there steals focus from whatever the user
is actively typing in.
