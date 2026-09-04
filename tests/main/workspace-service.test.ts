import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listOrganizations } from '../../src/main/services/workspace';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

describe('workspace service', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('listOrganizations', () => {
        it('maps the backend payload and normalizes is_current', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        {
                            id: 12,
                            slug: 'atlas-labs',
                            name: 'Atlas Labs',
                            role: 'member',
                            is_current: true
                        },
                        { id: 13, slug: 'counting-works', name: 'CountingWorks', role: 'admin' }
                    ]
                })
            );

            const result = await listOrganizations('token-123');

            expect(result).toEqual({
                ok: true,
                value: [
                    {
                        id: 12,
                        slug: 'atlas-labs',
                        name: 'Atlas Labs',
                        role: 'member',
                        isCurrent: true
                    },
                    {
                        id: 13,
                        slug: 'counting-works',
                        name: 'CountingWorks',
                        role: 'admin',
                        isCurrent: false
                    }
                ]
            });
        });

        it('drops malformed entries instead of forwarding them', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    organizations: [
                        { id: 12, slug: 'atlas-labs', name: 'Atlas Labs', role: 'member' },
                        { id: 0, slug: 'zero-id', name: 'Zero' },
                        { id: 14, slug: '', name: 'No slug' },
                        { id: 15, slug: 'no-name', name: '' },
                        null,
                        'not-an-object'
                    ]
                })
            );

            const result = await listOrganizations('token-123');

            expect(result.ok).toBe(true);
            expect(result.ok && result.value).toHaveLength(1);
            expect(result.ok && result.value[0].slug).toBe('atlas-labs');
        });

        it('returns session_expired on 401', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 401));

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
        });

        it('returns network_error when the request throws', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(listOrganizations('token-123')).resolves.toEqual({
                ok: false,
                error: { code: 'network_error' }
            });
        });
    });
});
