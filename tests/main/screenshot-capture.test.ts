import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSources = vi.fn();
const getAllDisplays = vi.fn();

vi.mock('electron', () => ({
    desktopCapturer: { getSources: (...args: unknown[]) => getSources(...args) },
    screen: { getAllDisplays: (...args: unknown[]) => getAllDisplays(...args) }
}));

function fakeSource(byte: number, isEmpty = false) {
    return { thumbnail: { toPNG: () => Buffer.from([byte]), isEmpty: () => isEmpty } };
}

describe('screenshot capture', () => {
    beforeEach(() => {
        getSources.mockReset();
        getAllDisplays.mockReset();
        getAllDisplays.mockReturnValue([{ size: { width: 1920, height: 1080 }, scaleFactor: 1 }]);
        getSources.mockResolvedValue([fakeSource(1)]);
    });

    it('captures a screen source per connected display, indexed by array position', async () => {
        getSources.mockResolvedValue([fakeSource(1), fakeSource(2)]);

        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');
        const captures = await captureAllDisplays();

        expect(captures).toEqual([
            { displayIndex: 0, png: Buffer.from([1]) },
            { displayIndex: 1, png: Buffer.from([2]) }
        ]);
    });

    it('asks desktopCapturer for screen sources only', async () => {
        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');
        await captureAllDisplays();

        expect(getSources).toHaveBeenCalledWith(expect.objectContaining({ types: ['screen'] }));
    });

    it('requests a thumbnail size at least as large as the widest/tallest connected display', async () => {
        getAllDisplays.mockReturnValue([
            { size: { width: 1920, height: 1080 }, scaleFactor: 1 },
            { size: { width: 1280, height: 800 }, scaleFactor: 2 }
        ]);

        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');
        await captureAllDisplays();

        expect(getSources).toHaveBeenCalledWith(
            expect.objectContaining({ thumbnailSize: { width: 2560, height: 1600 } })
        );
    });

    it('falls back to a non-zero thumbnail size when no displays are reported', async () => {
        getAllDisplays.mockReturnValue([]);

        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');
        await captureAllDisplays();

        expect(getSources).toHaveBeenCalledWith(
            expect.objectContaining({ thumbnailSize: { width: 1, height: 1 } })
        );
    });

    it('drops a display whose captured thumbnail came back empty, keeping the rest', async () => {
        getSources.mockResolvedValue([fakeSource(1), fakeSource(2, true), fakeSource(3)]);

        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');
        const captures = await captureAllDisplays();

        expect(captures).toEqual([
            { displayIndex: 0, png: Buffer.from([1]) },
            { displayIndex: 2, png: Buffer.from([3]) }
        ]);
    });

    it('propagates a desktopCapturer failure to the caller', async () => {
        getSources.mockRejectedValue(new Error('capture failed'));

        const { captureAllDisplays } = await import('@/main/services/screenshot/capture');

        await expect(captureAllDisplays()).rejects.toThrow('capture failed');
    });
});
