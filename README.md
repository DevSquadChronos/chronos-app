# Chronos App

Electron desktop application built with React 19, Vite and Tailwind CSS 4.

## Requirements

- Node.js 24+ (developed on v26)
- pnpm 11+ (`npm install -g pnpm`)
- macOS with Xcode Command Line Tools (only for `build-mac`)

## Installation

1. Clone the repository:

    ```bash
    git clone <repository-url>
    cd dtt-app
    ```

2. Create your local env file from the example:

    ```bash
    cp .env.example .env
    ```

    `DEV_SERVER_PORT` (default `5174`) sets the Vite dev server port used in development.

3. Install dependencies (this also runs `electron-builder install-app-deps` via `postinstall`):

    ```bash
    pnpm install
    ```

4. Start the app in development mode:

    ```bash
    pnpm dev
    ```

    This runs the Vite dev server on `http://localhost:$DEV_SERVER_PORT`, bundles the Electron main and preload
    processes with esbuild, and opens the Electron window with DevTools attached.

## Other commands

| Command          | Description                                                                   |
| ---------------- | ----------------------------------------------------------------------------- |
| `pnpm build`     | Build the renderer into `dist/app/` and the main/preload bundles into `dist/` |
| `pnpm build:mac` | Build and package a universal macOS `.dmg` and `.zip` into `release/`         |
| `pnpm format`    | Format the whole project with Prettier                                        |
