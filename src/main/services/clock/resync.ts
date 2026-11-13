import { CLOCK_RESYNC_PATH } from '@/main/constants/clock';
import { api } from '@/main/services/api';

export async function resyncClock(): Promise<boolean> {
    try {
        const result = await api.get<unknown>(CLOCK_RESYNC_PATH);
        return result.kind !== 'network-error';
    } catch {
        return false;
    }
}
