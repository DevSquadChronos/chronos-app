import { beforeEach, describe, expect, it, vi } from 'vitest';

const getMock = vi.fn();
const readSigningKey = vi.fn();
const writeSigningKey = vi.fn();
const deleteSigningKey = vi.fn();
const isSigningKeyStorageAvailable = vi.fn();

vi.mock('@/main/services/api', () => ({
    api: { get: (...args: unknown[]) => getMock(...args) }
}));

vi.mock('@/main/services/signing/key-store', () => ({
    readSigningKey: () => readSigningKey(),
    writeSigningKey: (...args: unknown[]) => writeSigningKey(...args),
    deleteSigningKey: () => deleteSigningKey(),
    isSigningKeyStorageAvailable: () => isSigningKeyStorageAvailable()
}));

const { clearSigningKey, getSigningKey, refreshSigningKey } =
    await import('@/main/services/signing/key');

const KEY_BODY = { key_id: 'key-1', key: 'c2VjcmV0' };
const KEY = { keyId: 'key-1', key: 'c2VjcmV0' };

describe('signing key', () => {
    beforeEach(() => {
        getMock.mockReset();
        readSigningKey.mockReset();
        writeSigningKey.mockReset();
        deleteSigningKey.mockReset();
        isSigningKeyStorageAvailable.mockReset();
        readSigningKey.mockReturnValue(null);
        writeSigningKey.mockReturnValue(true);
        isSigningKeyStorageAvailable.mockReturnValue(true);
        clearSigningKey();
    });

    it('fetches the key with the bearer token when none is stored', async () => {
        getMock.mockResolvedValue({ kind: 'success', data: KEY_BODY });

        const result = await getSigningKey('token-123');

        expect(getMock).toHaveBeenCalledWith('/api/auth/signing-key', { token: 'token-123' });
        expect(result).toEqual({ kind: 'success', data: KEY });
    });

    it('persists the fetched key', async () => {
        getMock.mockResolvedValue({ kind: 'success', data: KEY_BODY });

        await getSigningKey('token-123');

        expect(writeSigningKey).toHaveBeenCalledWith(KEY);
    });

    it('reuses the stored key without fetching, as after a restart', async () => {
        readSigningKey.mockReturnValue(KEY);

        const result = await getSigningKey('token-123');

        expect(result).toEqual({ kind: 'success', data: KEY });
        expect(getMock).not.toHaveBeenCalled();
    });

    it('reads the store once and then serves the held key', async () => {
        readSigningKey.mockReturnValue(KEY);

        await getSigningKey('token-123');
        await getSigningKey('token-123');

        expect(readSigningKey).toHaveBeenCalledTimes(1);
    });

    it('shares one fetch between concurrent callers', async () => {
        getMock.mockResolvedValue({ kind: 'success', data: KEY_BODY });

        const [first, second] = await Promise.all([
            getSigningKey('token-123'),
            getSigningKey('token-123')
        ]);

        expect(getMock).toHaveBeenCalledTimes(1);
        expect(first).toEqual(second);
    });

    it('does not fetch or hold a key when secure storage is unavailable', async () => {
        isSigningKeyStorageAvailable.mockReturnValue(false);

        await expect(getSigningKey('token-123')).resolves.toEqual({ kind: 'network-error' });

        expect(getMock).not.toHaveBeenCalled();
        expect(writeSigningKey).not.toHaveBeenCalled();
    });

    it('does not hold a key whose persistence failed', async () => {
        getMock.mockResolvedValue({ kind: 'success', data: KEY_BODY });
        writeSigningKey.mockReturnValueOnce(false);

        await expect(getSigningKey('token-123')).resolves.toEqual({ kind: 'network-error' });

        writeSigningKey.mockReturnValue(true);
        await getSigningKey('token-123');

        expect(getMock).toHaveBeenCalledTimes(2);
    });

    it('returns the network failure and holds nothing', async () => {
        getMock.mockResolvedValueOnce({ kind: 'network-error' });

        await expect(getSigningKey('token-123')).resolves.toEqual({ kind: 'network-error' });

        getMock.mockResolvedValueOnce({ kind: 'success', data: KEY_BODY });
        await getSigningKey('token-123');

        expect(getMock).toHaveBeenCalledTimes(2);
        expect(writeSigningKey).toHaveBeenCalledTimes(1);
    });

    it('returns the http status of a failed fetch', async () => {
        getMock.mockResolvedValue({ kind: 'http-error', status: 401 });

        await expect(getSigningKey('token-123')).resolves.toEqual({
            kind: 'http-error',
            status: 401
        });
    });

    it('treats a malformed body as an http-error and persists nothing', async () => {
        getMock.mockResolvedValueOnce({ kind: 'success', data: { key_id: '', key: 5 } });

        await expect(getSigningKey('token-123')).resolves.toEqual({
            kind: 'http-error',
            status: 200
        });

        expect(writeSigningKey).not.toHaveBeenCalled();
    });

    it('drops a key whose fetch finishes after the key was cleared', async () => {
        let release: (value: unknown) => void = () => {};
        getMock.mockReturnValueOnce(
            new Promise((resolve) => {
                release = resolve;
            })
        );

        const pending = getSigningKey('token-123');
        clearSigningKey();
        release({ kind: 'success', data: KEY_BODY });
        await pending;

        expect(writeSigningKey).not.toHaveBeenCalled();

        getMock.mockResolvedValueOnce({ kind: 'success', data: KEY_BODY });
        await getSigningKey('token-456');

        expect(getMock).toHaveBeenCalledTimes(2);
    });

    describe('refreshSigningKey', () => {
        const ROTATED_BODY = { key_id: 'key-2', key: 'cm90YXRlZA==' };
        const ROTATED = { keyId: 'key-2', key: 'cm90YXRlZA==' };

        it('fetches past the held and stored key, then replaces both', async () => {
            readSigningKey.mockReturnValue(KEY);
            await getSigningKey('token-123');
            getMock.mockResolvedValue({ kind: 'success', data: ROTATED_BODY });

            const result = await refreshSigningKey('token-123');

            expect(result).toEqual({ kind: 'success', data: ROTATED });
            expect(getMock).toHaveBeenCalledTimes(1);
            expect(writeSigningKey).toHaveBeenCalledWith(ROTATED);
            await expect(getSigningKey('token-123')).resolves.toEqual({
                kind: 'success',
                data: ROTATED
            });
        });

        it('leaves the old key in place when the refresh fails', async () => {
            readSigningKey.mockReturnValue(KEY);
            await getSigningKey('token-123');
            getMock.mockResolvedValue({ kind: 'network-error' });

            await expect(refreshSigningKey('token-123')).resolves.toEqual({
                kind: 'network-error'
            });

            expect(writeSigningKey).not.toHaveBeenCalled();
            await expect(getSigningKey('token-123')).resolves.toEqual({
                kind: 'success',
                data: KEY
            });
        });

        it('shares one fetch between concurrent refreshes', async () => {
            getMock.mockResolvedValue({ kind: 'success', data: ROTATED_BODY });

            await Promise.all([refreshSigningKey('token-123'), refreshSigningKey('token-123')]);

            expect(getMock).toHaveBeenCalledTimes(1);
        });

        it('does not fetch when secure storage is unavailable', async () => {
            isSigningKeyStorageAvailable.mockReturnValue(false);

            await expect(refreshSigningKey('token-123')).resolves.toEqual({
                kind: 'network-error'
            });

            expect(getMock).not.toHaveBeenCalled();
        });
    });

    it('clearSigningKey drops the held key and deletes the stored one', async () => {
        readSigningKey.mockReturnValue(KEY);
        await getSigningKey('token-123');
        deleteSigningKey.mockClear();

        clearSigningKey();

        expect(deleteSigningKey).toHaveBeenCalledTimes(1);

        readSigningKey.mockReturnValue(null);
        getMock.mockResolvedValue({ kind: 'success', data: KEY_BODY });
        await getSigningKey('token-123');

        expect(getMock).toHaveBeenCalledTimes(1);
    });
});
