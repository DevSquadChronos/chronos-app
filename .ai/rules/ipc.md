---
paths:
    - 'src/main/**/*.ts'
    - 'src/preload/**/*.ts'
---

# Main & Preload IPC

## Never expose raw ipcRenderer

Preload MUST wrap each capability as a named function on `window.api`.
Do not `exposeInMainWorld` anything that accepts a free-form channel string
(`invoke(channel)`, `send(channel)`, `on(channel, …)`). That turns XSS into
arbitrary main-process messaging.

```ts
// Good
contextBridge.exposeInMainWorld('api', {
    getAppInfo: () => ipcRenderer.invoke('app:info')
});

// Bad — channel chosen by renderer
contextBridge.exposeInMainWorld('api', {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args)
});
```

## Prefer handle + invoke

Register with `ipcMain.handle('domain:action', …)`. Use `send`/`on` only for
push or fire-and-forget, and say why in the feature contract.

## Validate on the main side

Treat every renderer payload as hostile. Normalize paths, URLs, and IDs before
`fs`, `shell`, or native calls. For privileged actions with multiple windows /
frames, check `event.sender` / `event.senderFrame`.

## Push listeners must unsubscribe cleanly

When main pushes to renderer, preload wraps the listener: drop
`IpcRendererEvent`, forward serializable args only, return
`() => ipcRenderer.removeListener(...)`. Never pass the renderer callback
straight into `ipcRenderer.on`.

## Same-change surface

A new channel is incomplete until main handler, preload method, renderer
caller, and `specs/<branch>/contracts/` entry land together.

## Security posture stays put

Do not flip `contextIsolation`, `nodeIntegration`, or `webSecurity` to unblock
a feature. `sandbox: false` is the current baseline — do not use it as license
to widen the bridge.
