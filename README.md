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

## License

Chronos is source-available under the Apache License 2.0 with the Commons Clause. See [LICENSE](LICENSE).

Anyone can install Chronos, use it inside their own organization, customize it and share customized versions for
free. Nobody may sell or commercialize it, including charging for hosting, consulting or support services built
around Chronos.

Chronos is provided "as is", as stated in the license.

## Notice for organizations that install Chronos

An organization that installs Chronos is responsible for how it monitors its own people.

What Chronos collects on the devices where it runs:

- Timer sessions, manual time entries and target hours
- Activity level: counts of mouse clicks and keystrokes
- Apps and web pages in use, to classify time as productive or not
- Screenshots captured randomly
- External device connections and commands identified as suspicious, for security alerts
- Data from integrations the organization or its users connect

Each organization that installs Chronos must:

- Inform the people it monitors, before tracking starts, what is collected and why.
- Have a lawful basis for the monitoring under the employment and data protection laws that apply to it, such as
  LGPD or GDPR.
- Set how long it keeps the data, and delete it after that.
- Publish its own terms of use for its users. The Chronos Terms and Conditions can be adapted as a template.

The Chronos authors do not operate other organizations' installations and have no access to their data.

**No support.** DEVSQUAD, LLC does not provide support, maintenance, updates or any other services to organizations
that install Chronos. Questions and bug reports can be shared through the public repository, with no guarantee of a
response.

## Name and logo

Anyone may use the Chronos name and logo, including for installations and customized versions. Selling Chronos is
still not allowed under the license.
