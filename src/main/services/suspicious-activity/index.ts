import { homedir } from 'node:os';
import { join } from 'node:path';
import { powerMonitor } from 'electron';
import { ARTIFICIAL_WINDOW_MS, HISTORY_POLL_MS } from '@/main/constants/suspicious-activity';
import { getActiveOrganizationSlug } from '@/main/services/active-organization';
import { toBackendTimestamp } from '@/main/services/api';
import { onActivitySample } from '@/main/services/idle-sidecar';
import { readSession } from '@/main/services/storage';
import { SUSPICIOUS_PATTERN } from '@/main/types/suspicious-activity';
import type {
    ActivitySample,
    HistoryCommand,
    HistoryShell,
    NewSuspiciousOccurrence,
    SuspiciousCaptureContext
} from '@/main/types/suspicious-activity';
import { createArtificialDetector } from './artificial';
import type { ArtificialDetector } from './artificial';
import { createHistoryWatcher } from './history';
import type { HistoryWatcher } from './history';
import { maskSecrets, truncateDetail } from './mask';
import { flushSuspiciousActivityQueue, persistOccurrence } from './queue';
import { matchSuspiciousCommand } from './rules';

const HISTORY_FILES: readonly { name: string; shell: HistoryShell }[] = [
    { name: '.zsh_history', shell: 'zsh' },
    { name: '.bash_history', shell: 'bash' }
];

let watchers: HistoryWatcher[] = [];
let pollTimer: ReturnType<typeof setInterval> | null = null;
let detector: ArtificialDetector | null = null;
let unsubscribeSamples: (() => void) | null = null;

function captureContext(): SuspiciousCaptureContext | null {
    const session = readSession();
    const organizationSlug = getActiveOrganizationSlug();

    if (!session || !organizationSlug) {
        return null;
    }

    return { userId: session.userId, organizationSlug };
}

function recordOccurrence(occurrence: NewSuspiciousOccurrence, label: string): void {
    const context = captureContext();

    if (!context) {
        return;
    }

    try {
        const id = persistOccurrence(context, occurrence);

        if (!id) {
            return;
        }

        console.info('[suspicious-activity] queued', id, label);
    } catch (error) {
        console.error('[suspicious-activity] failed to persist occurrence', label, error);

        return;
    }

    void flushSuspiciousActivityQueue().catch((error: unknown) => {
        console.error('[suspicious-activity] flush failed', error);
    });
}

function handleCommand({ shell, command, occurredAt }: HistoryCommand): void {
    const rule = matchSuspiciousCommand(command);

    if (!rule) {
        return;
    }

    recordOccurrence(
        {
            pattern: SUSPICIOUS_PATTERN.SUSPICIOUS_COMMAND,
            occurredAt,
            details: { command: truncateDetail(maskSecrets(command)), rule: rule.id, shell }
        },
        rule.id
    );
}

function handleSample(sample: ActivitySample): void {
    const detection = detector?.addSample(sample);

    if (!detection) {
        return;
    }

    recordOccurrence(
        {
            pattern: SUSPICIOUS_PATTERN.ARTIFICIAL_ACTIVITY,
            occurredAt: toBackendTimestamp(new Date(detection.startedAt).toISOString()),
            details: {
                signal: detection.signal,
                window_seconds: String(ARTIFICIAL_WINDOW_MS / 1000)
            }
        },
        detection.signal
    );
}

function resetDetector(): void {
    detector?.reset();
}

function pollHistory(): void {
    for (const watcher of watchers) {
        void watcher.poll();
    }
}

export function startSuspiciousActivityWatch(): void {
    stopSuspiciousActivityWatch();

    watchers = HISTORY_FILES.map(({ name, shell }) =>
        createHistoryWatcher(join(homedir(), name), shell, handleCommand)
    );

    for (const watcher of watchers) {
        void watcher.start();
    }

    pollTimer = setInterval(pollHistory, HISTORY_POLL_MS);

    detector = createArtificialDetector();
    unsubscribeSamples = onActivitySample(handleSample);
    powerMonitor.on('lock-screen', resetDetector);
}

export function stopSuspiciousActivityWatch(): void {
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }

    for (const watcher of watchers) {
        watcher.stop();
    }

    watchers = [];

    unsubscribeSamples?.();
    unsubscribeSamples = null;
    detector = null;
    powerMonitor.removeListener('lock-screen', resetDetector);
}
