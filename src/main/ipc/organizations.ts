import type { BrowserWindow, IpcMain } from 'electron';
import { z } from 'zod';
import { SET_ACTIVE_ORGANIZATION_ERROR_CODE } from '@/contracts/organizations';
import type {
    ListOrganizationsResult,
    SetActiveOrganizationResult
} from '@/contracts/organizations';
import { setActiveOrganizationSlug } from '@/main/services/active-organization';
import { maybeReportDevice } from '@/main/services/device/reporter';
import { refreshAndReconcileMonitoring } from '@/main/services/monitoring';
import { readSession } from '@/main/services/storage';
import { isKnownOrganization, listOrganizations } from '@/main/services/workspace';
import { refreshEffectiveTimezone } from './timezone';
import { withSession } from './with-session';

const setActiveOrganizationSchema = z.object({
    organizationSlug: z.string().min(1).max(255).nullable()
});

export function registerOrganizationHandlers(
    ipc: IpcMain,
    getWindow: () => BrowserWindow | null
): void {
    ipc.handle('organizations:list', async (): Promise<ListOrganizationsResult> => {
        const result = await withSession(getWindow, listOrganizations);

        return result.ok
            ? { ok: true, organizations: result.value }
            : { ok: false, error: result.error };
    });

    ipc.handle(
        'organizations:set-active',
        async (_event, payload: unknown): Promise<SetActiveOrganizationResult> => {
            if (!readSession()) {
                return {
                    ok: false,
                    error: { code: SET_ACTIVE_ORGANIZATION_ERROR_CODE.SESSION_EXPIRED }
                };
            }

            const parsed = setActiveOrganizationSchema.safeParse(payload);
            const slug = parsed.success ? parsed.data.organizationSlug : undefined;

            if (slug === undefined || (slug !== null && !isKnownOrganization(slug))) {
                return {
                    ok: false,
                    error: { code: SET_ACTIVE_ORGANIZATION_ERROR_CODE.INVALID_ORGANIZATION }
                };
            }

            setActiveOrganizationSlug(slug);
            void refreshAndReconcileMonitoring();
            void maybeReportDevice({ force: true }).catch((error: unknown) => {
                console.error('[device] report failed', error);
            });

            if (slug !== null) {
                void refreshEffectiveTimezone(getWindow, slug);
            }

            return { ok: true };
        }
    );
}
