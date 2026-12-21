import { contextBridge, ipcRenderer } from 'electron';
import type { AboutInfo } from '@/contracts/about';

contextBridge.exposeInMainWorld('api', {
    about: {
        getInfo: (): Promise<AboutInfo> => ipcRenderer.invoke('about:get-info'),

        openLicense: (): Promise<void> => ipcRenderer.invoke('about:open-license'),

        openSource: (): Promise<void> => ipcRenderer.invoke('about:open-source'),

        setHeight: (height: number): Promise<void> =>
            ipcRenderer.invoke('about:set-height', { height })
    }
});
