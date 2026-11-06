import { describe, expect, it, vi } from 'vitest';

async function loadModules() {
    vi.resetModules();

    const gitRemoteQueue = await import('@/main/services/sync/git-remote-queue');
    const account = await import('@/main/services/sync/account');

    return { gitRemoteQueue, account };
}

describe('git remote queue pause flag', () => {
    it('starts unpaused', async () => {
        const { gitRemoteQueue } = await loadModules();

        expect(gitRemoteQueue.isGitRemoteQueuePaused()).toBe(false);
    });

    it('pauses and resumes', async () => {
        const { gitRemoteQueue } = await loadModules();

        gitRemoteQueue.pauseAccountSync();
        expect(gitRemoteQueue.isGitRemoteQueuePaused()).toBe(true);

        gitRemoteQueue.resumeAccountSync();
        expect(gitRemoteQueue.isGitRemoteQueuePaused()).toBe(false);
    });

    it('follows pauseAllSync and resumeAllSync', async () => {
        const { gitRemoteQueue, account } = await loadModules();

        account.pauseAllSync();
        expect(gitRemoteQueue.isGitRemoteQueuePaused()).toBe(true);

        account.resumeAllSync();
        expect(gitRemoteQueue.isGitRemoteQueuePaused()).toBe(false);
    });
});
