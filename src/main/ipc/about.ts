import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { app, shell } from 'electron';
import { z } from 'zod';
import type { AboutInfo } from '@/contracts/about';
import { ABOUT_MAX_HEIGHT, ABOUT_MIN_HEIGHT } from '@/contracts/about';
import { getAboutWebContents, setAboutHeight } from '@/main/native/about/window';
import { licenseUrl, repositoryUrl } from '@/main/services/about/links';
import { TrustedDate } from '@/main/services/clock';

const setHeightPayloadSchema = z
    .object({ height: z.number().int().min(ABOUT_MIN_HEIGHT).max(ABOUT_MAX_HEIGHT) })
    .strict();

function assertAboutSender(event: IpcMainInvokeEvent, channel: string): void {
    const about = getAboutWebContents();

    if (
        about &&
        event.sender === about &&
        event.senderFrame &&
        event.senderFrame === about.mainFrame
    ) {
        return;
    }

    console.error(`[about] rejected sender for ${channel}`);

    throw new Error('about: unauthorized sender');
}

async function openFixedUrl(
    event: IpcMainInvokeEvent,
    channel: string,
    url: string | null
): Promise<void> {
    assertAboutSender(event, channel);

    if (url === null) {
        console.error(`[about] no url configured for ${channel}`);

        throw new Error('about: no url configured');
    }

    try {
        await shell.openExternal(url);
    } catch (error) {
        console.error(`[about] could not open the url for ${channel}`, error);

        throw new Error('about: could not open the link');
    }
}

export function registerAboutHandlers(ipc: IpcMain): void {
    ipc.handle('about:get-info', async (event): Promise<AboutInfo> => {
        assertAboutSender(event, 'about:get-info');

        return { version: app.getVersion(), year: new TrustedDate().getFullYear() };
    });

    ipc.handle('about:open-license', (event) =>
        openFixedUrl(event, 'about:open-license', licenseUrl())
    );

    ipc.handle('about:open-source', (event) =>
        openFixedUrl(event, 'about:open-source', repositoryUrl())
    );

    ipc.handle('about:set-height', async (event, payload: unknown): Promise<void> => {
        assertAboutSender(event, 'about:set-height');

        const parsed = setHeightPayloadSchema.safeParse(payload);

        if (!parsed.success) {
            throw new Error('about: invalid height');
        }

        setAboutHeight(parsed.data.height);
    });
}
