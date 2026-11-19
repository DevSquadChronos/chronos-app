import { api } from '@/main/services/api';

export async function resyncClock(): Promise<boolean> {
    try {
        const result = await api.get<unknown>('/up');

        return result.kind !== 'network-error';
    } catch {
        return false;
    }
}
