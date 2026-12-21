import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { app, shell } from 'electron';
import { z } from 'zod';
import { ABOUT_ERROR_CODE } from '@/contracts/about';
import type { AboutInfo, AboutOpenResult } from '@/contracts/about';
import {
    ABOUT_MAX_HEIGHT,
    ABOUT_MIN_HEIGHT,
    licenseUrl,
    repositoryUrl
} from '@/main/constants/about';
import { getAboutWebContents, setAboutHeight } from '@/main/native/about/window';
import { TrustedDate } from '@/main/services/clock';

const setHeightPayloadSchema = z
    .object({ height: z.number().int().min(ABOUT_MIN_HEIGHT).max(ABOUT_MAX_HEIGHT) })
    .strict();

function isAboutSender(event: IpcMainInvokeEvent, channel: string): boolean {
    const about = getAboutWebContents();

    if (
        about &&
        event.sender === about &&
        event.senderFrame &&
        event.senderFrame === about.mainFrame
    ) {
        return true;
    }

    console.error(`[about] rejected sender for ${channel}`);

    return false;
}

function assertAboutSender(event: IpcMainInvokeEvent, channel: string): void {
    if (!isAboutSender(event, channel)) {
        throw new Error('about: unauthorized sender');
    }
}

async function openFixedUrl(
    event: IpcMainInvokeEvent,
    channel: string,
    url: string | null
): Promise<AboutOpenResult> {
    if (!isAboutSender(event, channel)) {
        return { ok: false, error: { code: ABOUT_ERROR_CODE.FORBIDDEN } };
    }

    if (url === null) {
        console.error(`[about] no url configured for ${channel}`);

        return { ok: false, error: { code: ABOUT_ERROR_CODE.UNKNOWN_ERROR } };
    }

    try {
        await shell.openExternal(url);

        return { ok: true };
    } catch (error) {
        console.error(`[about] could not open the url for ${channel}`, error);

        return { ok: false, error: { code: ABOUT_ERROR_CODE.UNKNOWN_ERROR } };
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
