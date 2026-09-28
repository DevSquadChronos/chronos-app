import { desktopCapturer, screen } from 'electron';

export interface CapturedDisplay {
    displayIndex: number;
    png: Buffer;
}

function captureThumbnailSize(): { width: number; height: number } {
    const displays = screen.getAllDisplays();

    return {
        width: Math.max(1, ...displays.map((display) => display.size.width * display.scaleFactor)),
        height: Math.max(1, ...displays.map((display) => display.size.height * display.scaleFactor))
    };
}

export async function captureAllDisplays(): Promise<CapturedDisplay[]> {
    const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: captureThumbnailSize()
    });

    return sources
        .map((source, displayIndex) => ({ displayIndex, source }))
        .filter(({ source }) => !source.thumbnail.isEmpty())
        .map(({ displayIndex, source }) => ({
            displayIndex,
            png: source.thumbnail.toPNG()
        }));
}
