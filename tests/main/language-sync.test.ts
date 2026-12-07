import { beforeEach, describe, expect, it, vi } from 'vitest';

const put = vi.fn();
const readSession = vi.fn();
const getLanguage = vi.fn();

vi.mock('@/main/services/api', () => ({
    api: { put: (...args: unknown[]) => put(...args) }
}));
vi.mock('@/main/services/storage', () => ({ readSession: () => readSession() }));
vi.mock('@/main/services/language', () => ({
    getLanguage: () => getLanguage(),
    isSupportedLanguage: (value: unknown) => value === 'en' || value === 'pt' || value === 'es'
}));

describe('language sync (DTT-305)', () => {
    beforeEach(() => {
        put.mockReset().mockResolvedValue({ kind: 'success', data: {} });
        readSession.mockReset().mockReturnValue({ token: 'tok' });
        getLanguage.mockReset().mockReturnValue('pt');
    });

    it('reports the current language to the backend with the session token', async () => {
        const { syncLanguage } = await import('@/main/services/language-sync');

        await syncLanguage();

        expect(put).toHaveBeenCalledWith('/api/auth/language', {
            token: 'tok',
            body: { language: 'pt' }
        });
    });

    it('sends nothing when signed out', async () => {
        readSession.mockReturnValue(null);
        const { syncLanguage } = await import('@/main/services/language-sync');

        await syncLanguage();

        expect(put).not.toHaveBeenCalled();
    });

    it('does not throw when the backend is unreachable', async () => {
        put.mockResolvedValue({ kind: 'network-error' });
        const { syncLanguage } = await import('@/main/services/language-sync');

        await expect(syncLanguage()).resolves.toBeUndefined();
    });

    it('resends only when the backend copy differs', async () => {
        const { syncLanguageIfStale } = await import('@/main/services/language-sync');

        await syncLanguageIfStale('tok', 'pt');
        expect(put).not.toHaveBeenCalled();

        await syncLanguageIfStale('tok', 'en');
        await syncLanguageIfStale('tok', undefined);
        expect(put).toHaveBeenCalledTimes(2);
    });
});
