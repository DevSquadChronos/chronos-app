import { beforeEach, describe, expect, it, vi } from 'vitest';

const readSession = vi.fn();
const clearSession = vi.fn();
const stopLiveConnection = vi.fn();
const emitSessionInvalidated = vi.fn();

vi.mock('@/main/services/storage', () => ({
    readSession: () => readSession(),
    clearSession: () => clearSession()
}));

vi.mock('@/main/services/live-updates', () => ({
    stopLiveConnection: () => stopLiveConnection()
}));

vi.mock('@/main/ipc/auth-events', () => ({
    emitSessionInvalidated: (...args: unknown[]) => emitSessionInvalidated(...args)
}));

const MEMBER_1 = { token: 'token-member-1', userId: 'member-1' };
const MEMBER_2 = { token: 'token-member-2', userId: 'member-2' };
const EXPIRED = { ok: false as const, error: { code: 'session_expired' as const } };

describe('withSession (DTT-360)', () => {
    beforeEach(() => {
        readSession.mockReset();
        clearSession.mockReset();
        stopLiveConnection.mockReset();
        emitSessionInvalidated.mockReset();
    });

    it('signs the member out when their own token answers 401', async () => {
        const { withSession } = await import('@/main/ipc/with-session');

        readSession.mockReturnValue(MEMBER_1);

        expect(
            await withSession(
                () => null,
                async () => EXPIRED
            )
        ).toEqual(EXPIRED);
        expect(clearSession).toHaveBeenCalledTimes(1);
        expect(emitSessionInvalidated).toHaveBeenCalledTimes(1);
        expect(stopLiveConnection).toHaveBeenCalledTimes(1);
    });

    it("keeps the next member signed in when the previous member's request answers 401", async () => {
        const { withSession } = await import('@/main/ipc/with-session');

        readSession.mockReturnValue(MEMBER_1);

        const result = await withSession(
            () => null,
            async () => {
                readSession.mockReturnValue(MEMBER_2);

                return EXPIRED;
            }
        );

        expect(result).toEqual(EXPIRED);
        expect(clearSession).not.toHaveBeenCalled();
        expect(emitSessionInvalidated).not.toHaveBeenCalled();
        expect(stopLiveConnection).not.toHaveBeenCalled();
    });
});
