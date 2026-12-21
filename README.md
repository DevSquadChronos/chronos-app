# Chronos App

Electron desktop application built with React 19, Vite and Tailwind CSS 4.

## Requirements

- Node.js 24+ (developed on v26)
- pnpm 11+ (`npm install -g pnpm`)
- macOS with Xcode Command Line Tools (only for `build:mac`)

## Installation

1. Clone the repository:

    ```bash
    git clone <repository-url>
    cd chronos-app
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

## License

Chronos is source-available under the Apache License 2.0 with the Commons Clause. It is not an OSI-approved open
source license. See [LICENSE](LICENSE).

This section is a summary. Where it differs from [LICENSE](LICENSE), the license prevails.

Anyone can install Chronos, use it inside their own organization, customize it and share customized versions for
free. Nobody may sell Chronos: offer to others, for a fee, a product or service whose value comes entirely or
substantially from Chronos. This includes charging for hosting, consulting or support services built around Chronos.

Chronos is provided "as is", as stated in the license.

## Notice for organizations that install Chronos

An organization that installs Chronos is responsible for how it monitors its own people.

What the Chronos desktop app records on the devices where it runs, while a timer runs:

- Timer sessions
- Activity level: counts of keystrokes and mouse movements. It never records which keys are pressed.
- Apps and web pages in use, to classify time as productive or not
- The meeting app in use during a call, such as Zoom, Microsoft Teams or Google Meet
- Screenshots of each screen, at the interval the organization sets, unless the organization turns them off
- Terminal commands that match a list of risky commands, for security alerts. The app reads the shell history
  (`~/.zsh_history`, `~/.bash_history`) to find them, keeps only the matching commands and masks secrets in them.
- Keyboard or mouse input that looks automated, for security alerts. The app detects it from pointer position and
  click timing.

What it records whenever the person is signed in, even when no timer runs. Both are on by default and the
organization can turn them off:

- USB drives: when a drive is connected, its vendor, model, IDs, volume name, UUID, capacity and file system, and the
  name, folder path and size of each file on it. It never reads what is inside the files.
- Git remote changes: when a Git repository in the person's home folder changes where it sends code, the project
  folder and the old and new remote URLs.

The organization's Chronos server also holds manual time entries, target hours and data from integrations the
organization or its users connect, such as calendar events.

Each organization that installs Chronos must:

- Inform the people it monitors, before tracking starts, what is collected and why.
- Have a lawful basis for the monitoring under the employment and data protection laws that apply to it, such as
  LGPD or GDPR.
- Set how long it keeps the data, and delete it after that. Chronos does not delete screenshots, activity, app usage,
  or USB and Git events automatically, so the organization must do this itself.
- Publish its own terms of use for its users.

The Chronos authors do not operate other organizations' installations and have no access to their data.

**No support.** DEVSQUAD, LLC does not provide support, maintenance, updates or any other services to organizations
that install Chronos. Questions and bug reports can be shared through the public repository, with no guarantee of a
response.

## Name and logo

Anyone may use the Chronos name and logo, including for installations and customized versions, as long as they do
not imply that DEVSQUAD, LLC endorses or supports them. Selling Chronos is still not allowed. See
[TRADEMARKS.md](TRADEMARKS.md) for the full terms.
