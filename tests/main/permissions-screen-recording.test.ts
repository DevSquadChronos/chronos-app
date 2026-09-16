import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getMediaAccessStatus = vi.fn();
const openExternal = vi.fn().mockResolvedValue(undefined);

vi.mock('electron', () => ({
    shell: { openExternal: (...args: unknown[]) => openExternal(...args) },
    systemPreferences: {
        getMediaAccessStatus: (...args: unknown[]) => getMediaAccessStatus(...args)
    }
}));

const originalPlatform = process.platform;

function setPlatform(platform: string): void {
    Object.defineProperty(process, 'platform', { value: platform });
}

async function loadService() {
    vi.resetModules();
    return import('../../src/main/services/permissions/screen-recording');
}

describe('screen recording permission service', () => {
    beforeEach(() => {
        getMediaAccessStatus.mockReset();
        openExternal.mockReset().mockResolvedValue(undefined);
    });

    afterEach(() => {
        setPlatform(originalPlatform);
    });

    describe('getScreenRecordingStatus', () => {
        it('returns granted on darwin when the OS reports granted', async () => {
            setPlatform('darwin');
            getMediaAccessStatus.mockReturnValue('granted');

            const { getScreenRecordingStatus } = await loadService();

            expect(getScreenRecordingStatus()).toBe('granted');
        });

        it('returns denied on darwin when the OS reports denied', async () => {
            setPlatform('darwin');
            getMediaAccessStatus.mockReturnValue('denied');

            const { getScreenRecordingStatus } = await loadService();

            expect(getScreenRecordingStatus()).toBe('denied');
        });

        it('returns granted on darwin when the OS reports anything other than denied', async () => {
            setPlatform('darwin');
            getMediaAccessStatus.mockReturnValue('not-determined');

            const { getScreenRecordingStatus } = await loadService();

            expect(getScreenRecordingStatus()).toBe('granted');
        });

        it('never blocks when checking the permission throws', async () => {
            setPlatform('darwin');
            getMediaAccessStatus.mockImplementation(() => {
                throw new Error('not supported');
            });

            const { getScreenRecordingStatus } = await loadService();

            expect(getScreenRecordingStatus()).toBe('granted');
        });

        it.each(['win32', 'linux'])(
            'always returns granted on %s without checking the OS',
            async (platform) => {
                setPlatform(platform);

                const { getScreenRecordingStatus } = await loadService();

                expect(getScreenRecordingStatus()).toBe('granted');
                expect(getMediaAccessStatus).not.toHaveBeenCalled();
            }
        );
    });

    describe('openScreenRecordingSettings', () => {
        it('opens the macOS screen-recording privacy pane on darwin', async () => {
            setPlatform('darwin');

            const { openScreenRecordingSettings } = await loadService();

            await openScreenRecordingSettings();

            expect(openExternal).toHaveBeenCalledWith(
                'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
            );
        });

        it('does nothing on other platforms', async () => {
            setPlatform('linux');

            const { openScreenRecordingSettings } = await loadService();

            await openScreenRecordingSettings();

            expect(openExternal).not.toHaveBeenCalled();
        });
    });
});
