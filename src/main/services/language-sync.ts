import { api } from '@/main/services/api';
import { getLanguage, isSupportedLanguage } from '@/main/services/language';
import type { Language } from '@/main/services/language';
import { readSession } from '@/main/services/storage';

/** Reports the member's app language to the backend, which composes alert notifications in it. */
async function reportLanguage(token: string, language: Language): Promise<boolean> {
    const result = await api.put('/api/auth/language', { token, body: { language } });

    return result.kind === 'success';
}

/** Sends the current language for the signed-in member. A failure is retried on the next trigger. */
export async function syncLanguage(): Promise<void> {
    const session = readSession();

    if (!session) {
        return;
    }

    await reportLanguage(session.token, getLanguage());
}

/** Resends the language when the backend's copy differs, e.g. after a failed send or a first sign-in. */
export async function syncLanguageIfStale(token: string, reported: unknown): Promise<void> {
    const language = getLanguage();

    if (isSupportedLanguage(reported) && reported === language) {
        return;
    }

    await reportLanguage(token, language);
}
