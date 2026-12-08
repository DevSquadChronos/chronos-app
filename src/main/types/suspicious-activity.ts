export const SUSPICIOUS_PATTERN = {
    SUSPICIOUS_COMMAND: 'suspicious_command',
    ARTIFICIAL_ACTIVITY: 'artificial_activity'
} as const;

export type SuspiciousPattern = (typeof SUSPICIOUS_PATTERN)[keyof typeof SUSPICIOUS_PATTERN];

export const SUSPICIOUS_SEND_OUTCOME = {
    ACCEPTED: 'accepted',
    UNAUTHORIZED: 'unauthorized',
    FORBIDDEN: 'forbidden',
    NOT_FOUND: 'not-found',
    INVALID: 'invalid',
    RETRYABLE: 'retryable'
} as const;

export type SuspiciousSendOutcome =
    (typeof SUSPICIOUS_SEND_OUTCOME)[keyof typeof SUSPICIOUS_SEND_OUTCOME];

export const ARTIFICIAL_SIGNAL = {
    POINTER_JIGGLE: 'pointer_jiggle',
    REGULAR_CLICKS: 'regular_clicks'
} as const;

export type ArtificialSignal = (typeof ARTIFICIAL_SIGNAL)[keyof typeof ARTIFICIAL_SIGNAL];

export type HistoryShell = 'zsh' | 'bash';

export interface SuspiciousCaptureContext {
    userId: string;
    organizationSlug: string;
}

export interface NewSuspiciousOccurrence {
    pattern: SuspiciousPattern;
    occurredAt: string;
    details: Record<string, string>;
}

export interface QueuedSuspiciousOccurrence extends NewSuspiciousOccurrence {
    id: string;
    userId: string;
    organizationSlug: string;
    uploadAttempts: number;
}

export interface ActivitySample {
    at: number;
    pointerX: number;
    pointerY: number;
    keystrokes: number;
    clicks: number;
    mouseMovements: number;
}

export interface ArtificialDetection {
    signal: ArtificialSignal;
    startedAt: number;
}

export interface HistoryCommand {
    shell: HistoryShell;
    command: string;
    occurredAt: string;
}

export interface SuspiciousCommandRule {
    id: string;
    name: string;
    pattern: RegExp;
}
