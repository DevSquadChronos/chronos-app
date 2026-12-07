import { lstat, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { toBackendTimestamp } from '@/main/services/api';
import { TrustedDate } from '@/main/services/clock';
import { isGitRemoteMonitoringEnabled } from '@/main/services/monitoring-settings';
import { readSession } from '@/main/services/storage';
import type { GitCaptureContext, GitSidecarLine } from '@/main/types/git-remotes';
import { GitConfigParseError, parseGitConfig } from './config-parser';
import { applyConfigRead } from './diff';
import type { ConfigRead } from './diff';
import { clearKnown } from './known-remotes';
import { isGitRemoteMonitorRunning, startGitRemoteMonitor, stopGitRemoteMonitor } from './monitor';
import {
    deniedFolderPaths,
    noteReadDenied,
    probeProtectedFolders,
    reprobeDenied,
    resetProtectedFolders
} from './protected-folders';
import { discardFor, flushGitRemoteQueue } from './queue';

const DEBOUNCE_MS = 500;
const MAX_CONFIG_BYTES = 1024 * 1024;

interface PendingRead {
    timer: ReturnType<typeof setTimeout>;
    silent: boolean;
}

let starting: Promise<void> | null = null;
let pendingFolderScans: string[] = [];
let generation = 0;
const silentRoots = new Set<string>();
const pendingReads = new Map<string, PendingRead>();
const readChains = new Map<string, Promise<void>>();

function home(): string {
    return homedir();
}

function captureContext(): GitCaptureContext | null {
    const session = readSession();
    const organizationSlug = getActiveOrganizationSlug();

    if (!session || !organizationSlug) {
        return null;
    }

    return {
        userId: session.userId,
        organizationSlug,
        occurredAt: toBackendTimestamp(new TrustedDate().toISOString())
    };
}

function isUnderSilentRoot(path: string): boolean {
    for (const root of silentRoots) {
        if (path.startsWith(`${root}/`)) {
            return true;
        }
    }

    return false;
}

function errorCode(error: unknown): string | undefined {
    return (error as NodeJS.ErrnoException | null)?.code;
}

async function readConfig(configPath: string): Promise<ConfigRead | 'denied'> {
    try {
        const stats = await lstat(configPath);

        if (!stats.isFile() || stats.size > MAX_CONFIG_BYTES) {
            console.error('[git-remotes] ignoring unexpected config file', configPath);

            return { kind: 'unreadable' };
        }

        return { kind: 'parsed', config: parseGitConfig(await readFile(configPath, 'utf8')) };
    } catch (error) {
        if (errorCode(error) === 'ENOENT') {
            return { kind: 'missing' };
        }

        if (errorCode(error) === 'EPERM') {
            return 'denied';
        }

        if (error instanceof GitConfigParseError) {
            console.error('[git-remotes] could not parse config', configPath, error.message);
        } else {
            console.error('[git-remotes] could not read config', configPath, errorCode(error));
        }

        return { kind: 'unreadable' };
    }
}

function flushInBackground(): void {
    void flushGitRemoteQueue().catch((error: unknown) => {
        console.error('[git-remotes] flush failed', error);
    });
}

async function processConfig(
    configPath: string,
    silent: boolean,
    scheduledIn: number
): Promise<void> {
    const read = await readConfig(configPath);

    if (scheduledIn !== generation) {
        return;
    }

    if (read === 'denied') {
        noteReadDenied(home(), configPath);

        return;
    }

    const context = captureContext();

    if (!context) {
        return;
    }

    try {
        if (applyConfigRead(context, configPath, read, silent) > 0) {
            flushInBackground();
        }
    } catch (error) {
        console.error('[git-remotes] failed to persist events', configPath, error);
    }
}

function scheduleRead(configPath: string, silent: boolean): void {
    const pending = pendingReads.get(configPath);

    if (pending) {
        clearTimeout(pending.timer);
    }

    const shouldBeSilent = (pending?.silent ?? false) || silent;
    const scheduledIn = generation;
    const timer = setTimeout(() => {
        pendingReads.delete(configPath);

        const previous = readChains.get(configPath) ?? Promise.resolve();
        const next = previous.then(() => processConfig(configPath, shouldBeSilent, scheduledIn));

        readChains.set(configPath, next);
        void next.finally(() => {
            if (readChains.get(configPath) === next) {
                readChains.delete(configPath);
            }
        });
    }, DEBOUNCE_MS);

    pendingReads.set(configPath, { timer, silent: shouldBeSilent });
}

function handleLine(line: GitSidecarLine): void {
    switch (line.type) {
        case 'config':
            scheduleRead(line.path, isUnderSilentRoot(line.path));

            return;
        case 'scan-done':
            silentRoots.delete(line.root);

            return;
        case 'reset':
            console.error('[git-remotes] sidecar rescanning after', line.reason);

            return;
        case 'ready':
            return;
    }
}

function clearPendingReads(): void {
    generation += 1;

    for (const pending of pendingReads.values()) {
        clearTimeout(pending.timer);
    }

    pendingReads.clear();
}

function scanArgs(roots: readonly string[]): string[] {
    const skips = deniedFolderPaths(home()).flatMap((path) => ['--skip', path]);

    return [...roots.flatMap((root) => ['--scan', root]), ...skips];
}

function prepareSpawn(): string[] {
    if (pendingFolderScans.length > 0) {
        const roots = silentRoots.has(home())
            ? [home(), ...pendingFolderScans]
            : pendingFolderScans;

        pendingFolderScans = [];
        silentRoots.clear();

        for (const root of roots) {
            silentRoots.add(root);
        }

        return scanArgs(roots);
    }

    clearPendingReads();
    clearKnown();
    silentRoots.clear();
    silentRoots.add(home());

    return scanArgs([home()]);
}

function startMonitor(): void {
    startGitRemoteMonitor({ prepareSpawn, onLine: handleLine });
}

async function startMonitoring(): Promise<void> {
    await probeProtectedFolders(home());

    pendingFolderScans = [];
    startMonitor();
}

async function rescanGrantedFolders(): Promise<void> {
    const granted = await reprobeDenied(home());

    if (granted.length === 0 || !isGitRemoteMonitorRunning()) {
        return;
    }

    pendingFolderScans = granted;
    stopGitRemoteMonitor();
    startMonitor();
}

function shouldRun(): boolean {
    const session = readSession();
    const slug = getActiveOrganizationSlug();

    return session !== null && slug !== null && isGitRemoteMonitoringEnabled(session.userId, slug);
}

export function stopGitRemoteMonitoring(): void {
    stopGitRemoteMonitor();
    clearPendingReads();
    clearKnown();
    silentRoots.clear();
    pendingFolderScans = [];
    resetProtectedFolders();
}

export async function reconcileGitRemoteMonitoring(): Promise<void> {
    if (starting) {
        await starting;
    }

    if (!shouldRun()) {
        if (isGitRemoteMonitorRunning()) {
            stopGitRemoteMonitoring();
        }

        return;
    }

    if (!isGitRemoteMonitorRunning()) {
        starting = startMonitoring().finally(() => {
            starting = null;
        });
        await starting;

        return;
    }

    await rescanGrantedFolders();
}

export async function applyGitRemoteMonitoringSetting(): Promise<void> {
    const session = readSession();
    const slug = getActiveOrganizationSlug();

    if (session && slug && !isGitRemoteMonitoringEnabled(session.userId, slug)) {
        discardFor(session.userId, slug);
    }

    await reconcileGitRemoteMonitoring();
}
