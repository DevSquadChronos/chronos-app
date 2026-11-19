import { z } from 'zod';
import { api } from '@/main/services/api';
import type { BackendResult } from '@/main/types/global';
import type { SigningKey } from '@/main/types/signing';
import {
    deleteSigningKey,
    isSigningKeyStorageAvailable,
    readSigningKey,
    writeSigningKey
} from './key-store';

const SIGNING_KEY_PATH = '/api/auth/signing-key';

const keyResponseSchema = z.object({
    key_id: z.string().min(1),
    key: z.string().min(1)
});

let held: SigningKey | null = null;
let inflight: Promise<BackendResult<SigningKey>> | null = null;
let generation = 0;

async function fetchSigningKey(token: string): Promise<BackendResult<SigningKey>> {
    const result = await api.get<unknown>(SIGNING_KEY_PATH, { token });

    if (result.kind !== 'success') {
        console.error('[signing] key fetch failed', result);

        return result.kind === 'network-error'
            ? result
            : { kind: 'http-error', status: result.status };
    }

    const parsed = keyResponseSchema.safeParse(result.data);

    if (!parsed.success) {
        console.error('[signing] key fetch returned an unexpected body');

        return { kind: 'http-error', status: 200 };
    }

    return { kind: 'success', data: { keyId: parsed.data.key_id, key: parsed.data.key } };
}

function persist(result: BackendResult<SigningKey>, startedGeneration: number) {
    if (result.kind !== 'success' || startedGeneration !== generation) {
        return result;
    }

    if (!writeSigningKey(result.data)) {
        console.error('[signing] secure storage unavailable, key not stored');

        return { kind: 'network-error' } as const;
    }

    held = result.data;

    return result;
}

function sharedFetch(token: string): Promise<BackendResult<SigningKey>> {
    if (!inflight) {
        const startedGeneration = generation;
        const request = fetchSigningKey(token).then((result) => {
            if (inflight === request) {
                inflight = null;
            }

            return persist(result, startedGeneration);
        });

        inflight = request;
    }

    return inflight;
}

function storageUnavailable(): boolean {
    if (isSigningKeyStorageAvailable()) {
        return false;
    }

    console.error('[signing] secure storage unavailable, sync waits');

    return true;
}

export async function getSigningKey(token: string): Promise<BackendResult<SigningKey>> {
    if (held) {
        return { kind: 'success', data: held };
    }

    if (storageUnavailable()) {
        return { kind: 'network-error' };
    }

    const stored = readSigningKey();

    if (stored) {
        held = stored;

        return { kind: 'success', data: stored };
    }

    return sharedFetch(token);
}

export async function refreshSigningKey(token: string): Promise<BackendResult<SigningKey>> {
    if (storageUnavailable()) {
        return { kind: 'network-error' };
    }

    return sharedFetch(token);
}

export function clearSigningKey(): void {
    generation += 1;
    held = null;
    inflight = null;
    deleteSigningKey();
}
