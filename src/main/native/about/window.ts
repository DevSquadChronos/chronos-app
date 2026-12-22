import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow } from 'electron';
import type { WebContents } from 'electron';
import {
    ABOUT_INITIAL_HEIGHT,
    ABOUT_MAX_HEIGHT,
    ABOUT_MIN_HEIGHT,
    ABOUT_SHOW_FALLBACK_MS,
    ABOUT_WINDOW_WIDTH
} from '@/main/constants/about';

let aboutWindow: BrowserWindow | null = null;

function entryUrl(): string {
    if (process.env.NODE_ENV === 'development') {
        return `http://localhost:${process.env.DEV_SERVER_PORT ?? '5174'}/about.html`;
    }

    return pathToFileURL(resolve(__dirname, 'app/about.html')).href;
}

function stripUrlSuffix(url: string): string {
    return url.split('#')[0].split('?')[0];
}

function isOpen(): boolean {
    return aboutWindow !== null && !aboutWindow.isDestroyed();
}

export function getAboutWebContents(): WebContents | null {
    return aboutWindow !== null && isOpen() ? aboutWindow.webContents : null;
}

export function setAboutHeight(height: number): void {
    if (aboutWindow === null || !isOpen()) {
        return;
    }

    const clamped = Math.min(ABOUT_MAX_HEIGHT, Math.max(ABOUT_MIN_HEIGHT, height));
    const { x, y } = aboutWindow.getBounds();

    aboutWindow.setBounds({ x, y, width: ABOUT_WINDOW_WIDTH, height: clamped });
    showOnce(aboutWindow);
}

function showOnce(win: BrowserWindow): void {
    if (!win.isDestroyed() && !win.isVisible()) {
        win.show();
    }
}

export function showAboutWindow(): void {
    if (aboutWindow !== null && isOpen()) {
        if (aboutWindow.isMinimized()) {
            aboutWindow.restore();
        }

        aboutWindow.focus();

        return;
    }

    const win = new BrowserWindow({
        width: ABOUT_WINDOW_WIDTH,
        height: ABOUT_INITIAL_HEIGHT,
        show: false,
        frame: false,
        transparent: true,
        hasShadow: false,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        webPreferences: {
            preload: resolve(__dirname, 'about-preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            sandbox: true
        }
    });
    const entry = entryUrl();

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const blockForeignNavigation = (event: { preventDefault: () => void }, url: string): void => {
        if (stripUrlSuffix(url) !== stripUrlSuffix(entry)) {
            event.preventDefault();
        }
    };

    win.webContents.on('will-navigate', blockForeignNavigation);
    win.webContents.on('will-redirect', blockForeignNavigation);
    win.webContents.on('will-frame-navigate', (details) => {
        if (stripUrlSuffix(details.url) !== stripUrlSuffix(entry)) {
            details.preventDefault();
        }
    });
    win.on('closed', () => {
        if (aboutWindow === win) {
            aboutWindow = null;
        }
    });
    setTimeout(() => showOnce(win), ABOUT_SHOW_FALLBACK_MS);

    win.loadURL(entry).catch((error: unknown) => {
        console.error('[about] load failed', error);
    });
    aboutWindow = win;
}
