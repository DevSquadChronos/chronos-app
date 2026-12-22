import { beforeEach, describe, expect, it, vi } from 'vitest';

const exposed: Record<string, unknown> = {};

vi.mock('electron', () => ({
    contextBridge: {
        exposeInMainWorld: vi.fn((key: string, api: unknown) => {
            exposed[key] = api;
        })
    },
    ipcRenderer: {
        invoke: vi.fn().mockResolvedValue({
            name: 'Chronos',
            version: '0.1.0',
            platform: 'darwin'
        }),
        on: vi.fn(),
        removeListener: vi.fn()
    }
}));

describe('preload', () => {
    it('exposes window.api.getAppInfo wired to the app:info IPC channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as { getAppInfo: () => Promise<unknown> };
        const info = await api.getAppInfo();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('app:info');
        expect(info).toEqual({
            name: 'Chronos',
            version: '0.1.0',
            platform: 'darwin'
        });
    });

    it('exposes window.api.auth.signIn and cancelSignIn on their own channels, and nothing else to sign in (DTT-201)', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const auth = (exposed.api as { auth: Record<string, () => Promise<unknown>> }).auth;
        await auth.signIn();
        await auth.cancelSignIn();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('auth:sign-in');
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('auth:cancel-sign-in');
        expect(auth.signInWithPassword).toBeUndefined();
        expect(auth.signInWithGoogle).toBeUndefined();
    });

    it('exposes window.api.organizations.list wired to the organizations:list channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as { organizations: { list: () => Promise<unknown> } };
        await api.organizations.list();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('organizations:list');
    });

    it('exposes window.api.tasks.list wired to the tasks:list channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as { tasks: { list: (slug: string) => Promise<unknown> } };
        await api.tasks.list('atlas-labs');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tasks:list', {
            organizationSlug: 'atlas-labs'
        });
    });

    it('exposes window.api.timeSummary.get wired to the time-summary:get channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as { timeSummary: { get: (slug: string) => Promise<unknown> } };
        await api.timeSummary.get('atlas-labs');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('time-summary:get', {
            organizationSlug: 'atlas-labs'
        });
    });

    it('exposes the time summary read as a named method only', async () => {
        await import('@/preload/preload.ts');

        const timeSummary = (exposed.api as { timeSummary: Record<string, unknown> }).timeSummary;

        expect(Object.keys(timeSummary)).toEqual(['get']);
    });

    it('exposes window.api.targetHours.getDailyGoal wired to the target-hours:get-daily-goal channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as {
            targetHours: { getDailyGoal: (slug: string) => Promise<unknown> };
        };
        await api.targetHours.getDailyGoal('atlas-labs');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('target-hours:get-daily-goal', {
            organizationSlug: 'atlas-labs'
        });
    });

    it('exposes the daily goal read as a named method only', async () => {
        await import('@/preload/preload.ts');

        const targetHours = (exposed.api as { targetHours: Record<string, unknown> }).targetHours;

        expect(Object.keys(targetHours)).toEqual(['getDailyGoal']);
    });

    it('exposes the git remote status as named methods only', async () => {
        await import('@/preload/preload.ts');

        const gitRemotes = (exposed.api as { gitRemotes: Record<string, unknown> }).gitRemotes;

        expect(Object.keys(gitRemotes).sort()).toEqual([
            'getStatus',
            'onStatusChanged',
            'openPrivacySettings'
        ]);
    });

    it('wires gitRemotes.getStatus and openPrivacySettings to their channels without a payload', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const gitRemotes = (exposed.api as { gitRemotes: Record<string, () => Promise<unknown>> })
            .gitRemotes;

        await gitRemotes.getStatus();
        await gitRemotes.openPrivacySettings();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('git-remotes:get-status');
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('git-remotes:open-privacy-settings');
    });

    it('strips the IPC event from pushed git remote status and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const gitRemotes = (
            exposed.api as {
                gitRemotes: { onStatusChanged: (cb: (status: unknown) => void) => () => void };
            }
        ).gitRemotes;

        const unsubscribe = gitRemotes.onStatusChanged((status) => received.push(status));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, status: unknown) => void
        ];

        expect(channel).toBe('git-remotes:on-status-changed');

        handler({ sender: 'ipc-event' }, { unmonitoredFolders: ['documents'] });

        expect(received).toEqual([{ unmonitoredFolders: ['documents'] }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
            'git-remotes:on-status-changed',
            handler
        );
    });

    it('exposes window.api.timezone wired to its named channels (DTT-292)', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const timezone = (
            exposed.api as {
                timezone: {
                    getState: (slug: string) => Promise<unknown>;
                    set: (slug: string, timezone: string | null) => Promise<unknown>;
                    getEffective: () => Promise<unknown>;
                };
            }
        ).timezone;

        await timezone.getState('atlas-labs');
        await timezone.set('atlas-labs', 'Asia/Tokyo');
        await timezone.set('atlas-labs', null);
        await timezone.getEffective();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('timezone:get-state', {
            organizationSlug: 'atlas-labs'
        });
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('timezone:set', {
            organizationSlug: 'atlas-labs',
            timezone: 'Asia/Tokyo'
        });
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('timezone:set', {
            organizationSlug: 'atlas-labs',
            timezone: null
        });
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('timezone:get-effective');
    });

    it('exposes the timezone bridge as named methods only', async () => {
        await import('@/preload/preload.ts');

        const timezone = (exposed.api as { timezone: Record<string, unknown> }).timezone;

        expect(Object.keys(timezone).sort()).toEqual([
            'getEffective',
            'getState',
            'onChanged',
            'set'
        ]);
    });

    it('strips the IPC event from pushed timezone changes and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const timezone = (
            exposed.api as {
                timezone: { onChanged: (cb: (timezone: string | null) => void) => () => void };
            }
        ).timezone;

        const unsubscribe = timezone.onChanged((value) => received.push(value));
        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, timezone: unknown) => void
        ];

        expect(channel).toBe('timezone:on-changed');

        handler({ sender: 'ipc-event' }, 'Asia/Tokyo');
        handler({ sender: 'ipc-event' }, null);

        expect(received).toEqual(['Asia/Tokyo', null]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('timezone:on-changed', handler);
    });

    it('never exposes a generic channel passthrough', async () => {
        await import('@/preload/preload.ts');

        const api = exposed.api as Record<string, unknown>;

        expect(api.invoke).toBeUndefined();
        expect(api.send).toBeUndefined();
        expect(api.on).toBeUndefined();
        expect(api.ipcRenderer).toBeUndefined();
    });

    it('exposes the tracking commands as named methods only', async () => {
        await import('@/preload/preload.ts');

        const tracking = (exposed.api as { tracking: Record<string, unknown> }).tracking;

        expect(Object.keys(tracking).sort()).toEqual([
            'getState',
            'onProjectArchived',
            'onStateChanged',
            'pause',
            'resume',
            'start',
            'stop',
            'switchTask'
        ]);
        expect(tracking.invoke).toBeUndefined();
        expect(tracking.send).toBeUndefined();
        expect(tracking.on).toBeUndefined();
    });

    it.each([
        ['getState', 'tracking:get-state'],
        ['pause', 'tracking:pause'],
        ['resume', 'tracking:resume'],
        ['stop', 'tracking:stop']
    ])('wires tracking.%s to the %s channel', async (method, channel) => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const tracking = (exposed.api as { tracking: Record<string, () => Promise<unknown>> })
            .tracking;
        await tracking[method]();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith(channel);
    });

    it('forwards the switch payload to the tracking:switch channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const input = {
            organizationSlug: 'atlas-labs',
            taskId: 502,
            taskTitle: 'Retry queue',
            projectName: 'Mobile App'
        };

        const tracking = (
            exposed.api as { tracking: { switchTask: (input: unknown) => Promise<unknown> } }
        ).tracking;
        await tracking.switchTask(input);

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tracking:switch', input);
    });

    it('forwards the start payload to the tracking:start channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const input = {
            organizationSlug: 'atlas-labs',
            taskId: 501,
            taskTitle: 'Offline sync',
            projectName: 'Mobile App'
        };

        const tracking = (
            exposed.api as { tracking: { start: (input: unknown) => Promise<unknown> } }
        ).tracking;
        await tracking.start(input);

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tracking:start', input);
    });

    it('strips the IPC event from pushed snapshots and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const tracking = (
            exposed.api as {
                tracking: { onStateChanged: (cb: (snapshot: unknown) => void) => () => void };
            }
        ).tracking;

        const unsubscribe = tracking.onStateChanged((snapshot) => received.push(snapshot));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, snapshot: unknown) => void
        ];

        expect(channel).toBe('tracking:on-state-changed');

        handler({ sender: 'ipc-event' }, { sessionId: 'abc', status: 'running' });

        expect(received).toEqual([{ sessionId: 'abc', status: 'running' }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
            'tracking:on-state-changed',
            handler
        );
    });

    it('calls back with no payload when the project of the session was archived (DTT-337)', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const calls: unknown[][] = [];
        const tracking = (
            exposed.api as {
                tracking: { onProjectArchived: (cb: (...args: unknown[]) => void) => () => void };
            }
        ).tracking;

        const unsubscribe = tracking.onProjectArchived((...args) => calls.push(args));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, payload: unknown) => void
        ];

        expect(channel).toBe('tracking:on-project-archived');

        handler({ sender: 'ipc-event' }, null);

        expect(calls).toEqual([[]]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
            'tracking:on-project-archived',
            handler
        );
    });

    it('strips the IPC event from pushed capture warnings and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const screenshot = (
            exposed.api as {
                screenshot: { onCaptureWarning: (cb: (warning: unknown) => void) => () => void };
            }
        ).screenshot;

        const unsubscribe = screenshot.onCaptureWarning((warning) => received.push(warning));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, warning: unknown) => void
        ];

        expect(channel).toBe('screenshot:on-capture-warning');

        handler({ sender: 'ipc-event' }, {});

        expect(received).toEqual([{}]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
            'screenshot:on-capture-warning',
            handler
        );
    });
    it('exposes the idle answers as named methods only', async () => {
        await import('@/preload/preload.ts');

        const idle = (exposed.api as { idle: Record<string, unknown> }).idle;

        expect(Object.keys(idle).sort()).toEqual([
            'dismiss',
            'getPrompt',
            'notWorking',
            'onPromptChanged',
            'working'
        ]);
        expect(idle.invoke).toBeUndefined();
        expect(idle.send).toBeUndefined();
        expect(idle.on).toBeUndefined();
    });

    it('wires idle.getPrompt to the idle:get-prompt channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const idle = (exposed.api as { idle: { getPrompt: () => Promise<unknown> } }).idle;
        await idle.getPrompt();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('idle:get-prompt');
    });

    it.each([
        ['working', 'idle:working'],
        ['notWorking', 'idle:not-working'],
        ['dismiss', 'idle:dismiss']
    ])('sends the episode id with idle.%s', async (method, channel) => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const idle = (exposed.api as { idle: Record<string, (id: string) => Promise<unknown>> })
            .idle;
        await idle[method]('0d6d7f8e-1a2b-4c3d-9e0f-112233445566');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith(channel, {
            episodeId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566'
        });
    });

    it('strips the IPC event from pushed idle prompts and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const idle = (
            exposed.api as {
                idle: { onPromptChanged: (cb: (prompt: unknown) => void) => () => void };
            }
        ).idle;

        const unsubscribe = idle.onPromptChanged((prompt) => received.push(prompt));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, prompt: unknown) => void
        ];

        expect(channel).toBe('idle:on-prompt-changed');

        handler({ sender: 'ipc-event' }, { episodeId: 'abc', idleMs: 300_000 });

        expect(received).toEqual([{ episodeId: 'abc', idleMs: 300_000 }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('idle:on-prompt-changed', handler);
    });

    it('exposes the sync answers as named methods only (DTT-103)', async () => {
        await import('@/preload/preload.ts');

        const sync = (exposed.api as { sync: Record<string, unknown> }).sync;

        expect(Object.keys(sync).sort()).toEqual(['getStatus', 'onStateChanged', 'recheck']);
        expect(sync.invoke).toBeUndefined();
        expect(sync.send).toBeUndefined();
        expect(sync.on).toBeUndefined();
    });

    it('wires sync.getStatus to the sync:get-status channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const sync = (exposed.api as { sync: { getStatus: () => Promise<unknown> } }).sync;
        await sync.getStatus();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('sync:get-status');
    });

    it('strips the IPC event from pushed sync status and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const sync = (
            exposed.api as {
                sync: { onStateChanged: (cb: (status: unknown) => void) => () => void };
            }
        ).sync;

        const unsubscribe = sync.onStateChanged((status) => received.push(status));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, status: unknown) => void
        ];

        expect(channel).toBe('sync:on-state-changed');

        handler(
            { sender: 'ipc-event' },
            { controlQueue: 'idle', mediaQueue: 'idle', online: true }
        );

        expect(received).toEqual([{ controlQueue: 'idle', mediaQueue: 'idle', online: true }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('sync:on-state-changed', handler);
    });

    it('exposes window.api.organizations.setActive wired to the organizations:set-active channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as {
            organizations: { setActive: (slug: string | null) => Promise<unknown> };
        };
        await api.organizations.setActive('atlas-labs');

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('organizations:set-active', {
            organizationSlug: 'atlas-labs'
        });
    });

    it('exposes the time data push as a named method only', async () => {
        await import('@/preload/preload.ts');

        const timeData = (exposed.api as { timeData: Record<string, unknown> }).timeData;

        expect(Object.keys(timeData)).toEqual(['onChanged']);
        expect(timeData.invoke).toBeUndefined();
        expect(timeData.send).toBeUndefined();
        expect(timeData.on).toBeUndefined();
    });

    it('strips the IPC event from pushed time data changes and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const timeData = (
            exposed.api as {
                timeData: { onChanged: (cb: (change: unknown) => void) => () => void };
            }
        ).timeData;

        const unsubscribe = timeData.onChanged((change) => received.push(change));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, change: unknown) => void
        ];

        expect(channel).toBe('time-data:on-changed');

        handler({ sender: 'ipc-event' }, { organizationSlug: 'atlas-labs' });

        expect(received).toEqual([{ organizationSlug: 'atlas-labs' }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('time-data:on-changed', handler);
    });
    it('exposes the tray bridge as named methods only', async () => {
        await import('@/preload/preload.ts');

        const tray = (exposed.api as { tray: Record<string, unknown> }).tray;

        expect(Object.keys(tray).sort()).toEqual([
            'dismiss',
            'getMenuState',
            'onMenuState',
            'onShown',
            'openWindow',
            'quit',
            'setHeight',
            'signOut'
        ]);
        expect(tray.invoke).toBeUndefined();
        expect(tray.send).toBeUndefined();
        expect(tray.on).toBeUndefined();
    });

    it('wires tray.getMenuState to the tray:get-menu-state channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const tray = (exposed.api as { tray: { getMenuState: () => Promise<unknown> } }).tray;
        await tray.getMenuState();

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tray:get-menu-state');
    });

    it('wraps the height in an object for the tray:set-height channel', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const tray = (exposed.api as { tray: { setHeight: (height: number) => Promise<void> } })
            .tray;
        await tray.setHeight(320);

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('tray:set-height', { height: 320 });
    });

    it('strips the IPC event from pushed tray state and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[] = [];
        const tray = (
            exposed.api as { tray: { onMenuState: (cb: (state: unknown) => void) => () => void } }
        ).tray;

        const unsubscribe = tray.onMenuState((state) => received.push(state));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown, state: unknown) => void
        ];

        expect(channel).toBe('tray:on-menu-state');

        handler({ sender: 'ipc-event' }, { status: 'idle' });

        expect(received).toEqual([{ status: 'idle' }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('tray:on-menu-state', handler);
    });

    it('subscribes tray.onShown to the tray:on-shown channel and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const calls: number[] = [];
        const received: unknown[] = [];
        const tray = (
            exposed.api as { tray: { onShown: (cb: (...args: unknown[]) => void) => () => void } }
        ).tray;

        const unsubscribe = tray.onShown((...args) => {
            calls.push(1);
            received.push(args);
        });

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown) => void
        ];

        expect(channel).toBe('tray:on-shown');

        handler({ sender: 'ipc-event' }, null);

        expect(calls).toEqual([1]);
        expect(received).toEqual([[]]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('tray:on-shown', handler);
    });
    it.each([
        ['signOut', 'tray:sign-out'],
        ['quit', 'tray:quit'],
        ['dismiss', 'tray:dismiss'],
        ['openWindow', 'tray:open-window']
    ])('wires tray.%s to the %s channel without a payload', async (method, channel) => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const tray = (exposed.api as { tray: Record<string, () => Promise<unknown>> }).tray;
        await tray[method]();

        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith(channel);
    });
    it('exposes the clock bridge as named methods only', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const clock = (exposed.api as { clock: Record<string, unknown> }).clock;

        expect(Object.keys(clock).sort()).toEqual(['getNow', 'onChanged']);
        expect(clock.invoke).toBeUndefined();
        expect(clock.send).toBeUndefined();
        expect(clock.on).toBeUndefined();

        await (clock.getNow as () => Promise<unknown>)();

        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith('clock:get-now');
    });

    it('strips the IPC event from clock change pushes and unsubscribes cleanly', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const received: unknown[][] = [];
        const clock = (
            exposed.api as {
                clock: { onChanged: (cb: (...args: unknown[]) => void) => () => void };
            }
        ).clock;

        const unsubscribe = clock.onChanged((...args) => received.push(args));

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
            string,
            (event: unknown) => void
        ];

        expect(channel).toBe('clock:on-changed');

        handler({ sender: 'ipc-event' });

        expect(received).toEqual([[]]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith('clock:on-changed', handler);
    });

    it('exposes window.api.trackReminder with named methods only', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const trackReminder = (
            exposed.api as {
                trackReminder: {
                    getSettings: () => Promise<unknown>;
                    setEnabled: (enabled: boolean) => Promise<unknown>;
                    setFirstReminderMinutes: (minutes: number) => Promise<unknown>;
                };
            }
        ).trackReminder;

        expect(Object.keys(trackReminder).sort()).toEqual([
            'getSettings',
            'onSettingsChanged',
            'setEnabled',
            'setFirstReminderMinutes'
        ]);

        await trackReminder.getSettings();
        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith('track-reminder:get-settings');

        await trackReminder.setEnabled(false);
        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith('track-reminder:set-enabled', {
            enabled: false
        });

        await trackReminder.setFirstReminderMinutes(15);
        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith(
            'track-reminder:set-first-reminder-minutes',
            { minutes: 15 }
        );
    });

    it('wires trackReminder.onSettingsChanged without the IPC event and unsubscribes', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        const api = exposed.api as {
            trackReminder: {
                onSettingsChanged: (cb: (settings: unknown) => void) => () => void;
            };
        };
        const received: unknown[] = [];
        const unsubscribe = api.trackReminder.onSettingsChanged((settings) =>
            received.push(settings)
        );

        const [channel, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as unknown as [
            string,
            (event: unknown, settings: unknown) => void
        ];

        expect(channel).toBe('track-reminder:on-settings-changed');

        handler({ sender: 'ipc-event' }, { enabled: false });

        expect(received).toEqual([{ enabled: false }]);

        unsubscribe();

        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
            'track-reminder:on-settings-changed',
            handler
        );
    });
    type Api = Record<string, Record<string, (...args: unknown[]) => unknown>>;

    const api = (): Api => exposed.api as Api;

    it.each<[string, (a: Api) => unknown, string, unknown[]]>([
        ['auth.getSession', (a) => a.auth.getSession(), 'auth:get-session', []],
        ['auth.signOut', (a) => a.auth.signOut(), 'auth:sign-out', [{}]],
        [
            'auth.signOut with force',
            (a) => a.auth.signOut({ force: true }),
            'auth:sign-out',
            [{ force: true }]
        ],
        [
            'projects.list',
            (a) => a.projects.list('atlas-labs'),
            'projects:list',
            [{ organizationSlug: 'atlas-labs' }]
        ],
        [
            'tasks.localOverlay',
            (a) => a.tasks.localOverlay('atlas-labs'),
            'tasks:local-overlay',
            [{ organizationSlug: 'atlas-labs' }]
        ],
        [
            'tasks.setPinned',
            (a) => a.tasks.setPinned('atlas-labs', 502, true),
            'tasks:set-pinned',
            [{ organizationSlug: 'atlas-labs', taskId: 502, pinned: true }]
        ],
        [
            'tasks.create',
            (a) => a.tasks.create('atlas-labs', { title: 'Write docs', projectId: 7 }),
            'tasks:create',
            [{ organizationSlug: 'atlas-labs', title: 'Write docs', projectId: 7 }]
        ],
        [
            'timebox.create',
            (a) => a.timebox.create('atlas-labs', 502, { limitMinutes: 90 }),
            'timebox:create',
            [{ organizationSlug: 'atlas-labs', taskId: 502, limitMinutes: 90 }]
        ],
        [
            'timebox.update',
            (a) => a.timebox.update('atlas-labs', 502, { limitMinutes: 45 }),
            'timebox:update',
            [{ organizationSlug: 'atlas-labs', taskId: 502, limitMinutes: 45 }]
        ],
        [
            'timebox.remove',
            (a) => a.timebox.remove('atlas-labs', 502),
            'timebox:remove',
            [{ organizationSlug: 'atlas-labs', taskId: 502 }]
        ],
        [
            'timeEntries.list',
            (a) => a.timeEntries.list('atlas-labs'),
            'time-entries:list',
            [{ organizationSlug: 'atlas-labs' }]
        ],
        [
            'timeEntries.openProject',
            (a) => a.timeEntries.openProject('atlas-labs', 9),
            'time-entries:open-project',
            [{ organizationSlug: 'atlas-labs', projectId: 9 }]
        ],
        [
            'permissions.getScreenRecordingStatus',
            (a) => a.permissions.getScreenRecordingStatus(),
            'permissions:get-screen-recording-status',
            []
        ],
        [
            'permissions.openScreenRecordingSettings',
            (a) => a.permissions.openScreenRecordingSettings(),
            'permissions:open-screen-recording-settings',
            []
        ],
        ['sync.recheck', (a) => a.sync.recheck(), 'sync:recheck', []],
        [
            'webApp.openTimeEdit',
            (a) => a.webApp.openTimeEdit({ organizationSlug: 'atlas-labs', taskId: 502 }),
            'webApp:open-time-edit',
            [{ organizationSlug: 'atlas-labs', taskId: 502 }]
        ]
    ])('wires window.api.%s to its channel and payload', async (_label, call, channel, payload) => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/preload.ts');

        await call(api());

        expect(ipcRenderer.invoke).toHaveBeenCalledWith(channel, ...payload);
    });

    it.each<[string, (a: Api, cb: (payload: unknown) => void) => unknown, string, unknown]>([
        [
            'auth.onSessionInvalidated',
            (a, cb) => a.auth.onSessionInvalidated(cb),
            'auth:on-session-invalidated',
            { reason: 'expired' }
        ],
        ['auth.onSignedOut', (a, cb) => a.auth.onSignedOut(cb), 'auth:on-signed-out', null],
        [
            'auth.onSessionUpdated',
            (a, cb) => a.auth.onSessionUpdated(cb),
            'auth:on-session-updated',
            { organizationSlug: 'atlas-labs' }
        ],
        ['timebox.onAlert', (a, cb) => a.timebox.onAlert(cb), 'timebox:on-alert', { taskId: 502 }],
        [
            'alerts.onOpenTask',
            (a, cb) => a.alerts.onOpenTask(cb),
            'alerts:open-task',
            { organizationSlug: 'atlas-labs', taskId: 502 }
        ]
    ])(
        'strips the IPC event from pushed %s and unsubscribes cleanly',
        async (_label, subscribe, channel, payload) => {
            const { ipcRenderer } = await import('electron');
            await import('@/preload/preload.ts');

            const received: unknown[] = [];
            const unsubscribe = subscribe(api(), (value) => received.push(value)) as () => void;

            const [registered, handler] = vi.mocked(ipcRenderer.on).mock.calls.at(-1) as [
                string,
                (event: unknown, value: unknown) => void
            ];

            expect(registered).toBe(channel);

            handler({ sender: 'ipc-event' }, payload);

            expect(received).toEqual([payload]);

            unsubscribe();

            expect(ipcRenderer.removeListener).toHaveBeenCalledWith(channel, handler);
        }
    );
});

describe('preload about bridge (DTT-374)', () => {
    beforeEach(() => {
        vi.resetModules();

        for (const key of Object.keys(exposed)) {
            delete exposed[key];
        }
    });

    it('keeps about out of the main window bridge', async () => {
        await import('@/preload/preload.ts');

        expect(exposed.api).not.toHaveProperty('about');
    });

    it('exposes only the about namespace on its own bridge', async () => {
        await import('@/preload/about-preload.ts');

        expect(Object.keys(exposed.api as object)).toEqual(['about']);

        const about = (exposed.api as { about: Record<string, unknown> }).about;

        expect(Object.keys(about).sort()).toEqual([
            'getInfo',
            'openLicense',
            'openSource',
            'setHeight'
        ]);
        expect(about.invoke).toBeUndefined();
        expect(about.send).toBeUndefined();
        expect(about.on).toBeUndefined();
    });

    it('wires about.getInfo and about.setHeight to their channels', async () => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/about-preload.ts');

        const about = (
            exposed.api as {
                about: { getInfo: () => Promise<unknown>; setHeight: (h: number) => Promise<void> };
            }
        ).about;

        await about.getInfo();
        await about.setHeight(321);

        expect(ipcRenderer.invoke).toHaveBeenCalledWith('about:get-info');
        expect(ipcRenderer.invoke).toHaveBeenCalledWith('about:set-height', { height: 321 });
    });

    it.each([
        ['openLicense', 'about:open-license'],
        ['openSource', 'about:open-source']
    ])('wires about.%s to %s without forwarding arguments', async (method, channel) => {
        const { ipcRenderer } = await import('electron');
        await import('@/preload/about-preload.ts');

        const about = (exposed.api as { about: Record<string, (...args: unknown[]) => unknown> })
            .about;

        await about[method]('https://evil.example/');

        expect(ipcRenderer.invoke).toHaveBeenLastCalledWith(channel);
    });
});
