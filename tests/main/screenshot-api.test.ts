import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import type { QueuedScreenshot } from '@/contracts/screenshots';
import { fetchMonitoringSettings, uploadQueuedScreenshot } from '@/main/services/screenshot/api';

vi.mock('@/main/services/signing/key', () => ({
    getSigningKey: async () => ({ kind: 'success', data: { keyId: 'key-1', key: 'c2VjcmV0' } })
}));

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body
    } as Response;
}

function entry(overrides: Partial<QueuedScreenshot> = {}): QueuedScreenshot {
    return {
        id: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        clientSessionId: 'a1b2c3d4-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        userId: 'member-1',
        capturedAt: '2026-09-04T13:00:00.000Z',
        displayIndex: 0,
        filePath: '/tmp/dtt-app-test/screenshots/0d6d7f8e.png',
        uploadAttempts: 0,
        ...overrides
    };
}

describe('screenshot api', () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('uploadQueuedScreenshot', () => {
        it('posts multipart form data to the session-scoped path with the bearer token', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        client_id: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                        monitoringSettings: {
                            screenshotCapture: true,
                            screenshotInterval: 10,
                            blurScreenshots: false
                        }
                    },
                    202
                )
            );

            await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1, 2, 3]));

            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock.mock.calls[0][0]).toContain(
                '/api/organizations/atlas-labs/tracking/sessions/a1b2c3d4-1a2b-4c3d-9e0f-112233445566/screenshots'
            );

            const [, init] = fetchMock.mock.calls[0];
            expect(init.method).toBe('POST');
            expect(init.headers.Authorization).toBe('Bearer token-123');
            expect(init.body).toBeInstanceOf(FormData);

            const form = init.body as FormData;
            expect(form.get('display_index')).toBe('0');
            expect(form.get('captured_at')).toBe('2026-09-04T13:00:00+00:00');
            expect(form.get('image')).toBeInstanceOf(Blob);
        });

        it('sends the queue entry id as client_id, for backend-side dedup (DTT-103)', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ monitoringSettings: {} }));

            await uploadQueuedScreenshot(
                'token-123',
                entry({ id: 'queue-entry-42' }),
                Buffer.from([1])
            );

            const form = fetchMock.mock.calls[0][1].body as FormData;
            expect(form.get('client_id')).toBe('queue-entry-42');
        });

        it('lets FormData set its own content type so the multipart boundary survives', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ monitoringSettings: {} }));

            await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]));

            expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBeUndefined();
        });

        it('treats a 202 as delivered and applies the returned monitoring settings', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        client_id: 'queue-entry-42',
                        monitoringSettings: {
                            screenshotCapture: true,
                            screenshotInterval: 10,
                            blurScreenshots: false,
                            idleReminder: 7
                        }
                    },
                    202
                )
            );

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({
                ok: true,
                settings: {
                    screenshotCapture: true,
                    screenshotIntervalMinutes: 10,
                    blurScreenshots: false,
                    idleReminderMinutes: 7,
                    usbMonitoring: false,
                    gitRemoteMonitoring: false
                }
            });
        });

        it('never reads a returned screenshot record', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        screenshot: { id: 'shot-1' },
                        client_id: 'queue-entry-42',
                        monitoringSettings: {
                            screenshotCapture: true,
                            screenshotInterval: 10,
                            blurScreenshots: false
                        }
                    },
                    202
                )
            );

            const result = await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]));

            expect(result).not.toHaveProperty('screenshot');
        });

        it.each([
            ['a 202 with no monitoring settings', { client_id: 'queue-entry-42' }],
            ['a 202 with settings that are not an object', { monitoringSettings: 'nope' }],
            ['a 202 with settings missing required fields', { monitoringSettings: {} }]
        ])('treats %s as delivered, with no settings to apply', async (_label, body) => {
            fetchMock.mockResolvedValue(jsonResponse(body, 202));

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: true });
        });

        it('treats a 202 with no body as delivered, with no settings to apply', async () => {
            fetchMock.mockResolvedValue({
                ok: true,
                status: 202,
                json: async () => {
                    throw new SyntaxError('Unexpected end of JSON input');
                }
            } as unknown as Response);

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: true });
        });

        it('classifies a 429 as throttled', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 429));

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: false, errorKind: 'throttled' });
        });

        it('never sends a task id — the backend resolves the task from the session and captured_at', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ monitoringSettings: {} }));

            await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]));

            const form = fetchMock.mock.calls[0][1].body as FormData;
            expect(form.get('task_id')).toBeNull();
        });

        it('encodes the slug and client session id into the path', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ monitoringSettings: {} }));

            await uploadQueuedScreenshot(
                'token-123',
                entry({ organizationSlug: 'atlas labs', clientSessionId: 'session/with slash' }),
                Buffer.from([1])
            );

            expect(fetchMock.mock.calls[0][0]).toContain(
                '/api/organizations/atlas%20labs/tracking/sessions/session%2Fwith%20slash/screenshots'
            );
        });

        it('reports success and carries the refreshed monitoring settings through', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        client_id: 'queue-entry-42',
                        monitoringSettings: {
                            screenshotCapture: false,
                            screenshotInterval: 5,
                            blurScreenshots: true,
                            idleReminder: 15
                        }
                    },
                    202
                )
            );

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({
                ok: true,
                settings: {
                    screenshotCapture: false,
                    screenshotIntervalMinutes: 5,
                    blurScreenshots: true,
                    idleReminderMinutes: 15,
                    usbMonitoring: false,
                    gitRemoteMonitoring: false
                }
            });
        });

        it.each([401, 403])(
            'classifies a %i as an account-level error (DTT-103)',
            async (status) => {
                fetchMock.mockResolvedValue(jsonResponse({}, status));

                await expect(
                    uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
                ).resolves.toEqual({ ok: false, errorKind: 'account' });
            }
        );

        it.each([404, 422])(
            'classifies a %i as a rejected, item-level error (DTT-103)',
            async (status) => {
                fetchMock.mockResolvedValue(jsonResponse({}, status));

                await expect(
                    uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
                ).resolves.toEqual({ ok: false, errorKind: 'rejected' });
            }
        );

        it('signs the upload', async () => {
            fetchMock.mockResolvedValue(jsonResponse({ monitoringSettings: {} }));

            await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]));

            const headers = fetchMock.mock.calls[0][1].headers;

            expect(headers['X-Signature']).toMatch(/^v1=[0-9a-f]{64}$/);
            expect(headers['X-Signature-Key-Id']).toBe('key-1');
        });

        it('classifies a 400 signature rejection as a signature failure, kept for retry', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 400));

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: false, errorKind: 'signature' });
        });

        it('classifies a server fault as retryable (DTT-103)', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 500));

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: false, errorKind: 'retryable' });
        });

        it('resolves rather than throwing when the request fails, and classifies it as retryable', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(
                uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]))
            ).resolves.toEqual({ ok: false, errorKind: 'retryable' });
        });
    });

    describe('fetchMonitoringSettings', () => {
        it('gets the organization-scoped monitoring settings with the bearer token', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    monitoringSettings: {
                        screenshotCapture: true,
                        screenshotInterval: 15,
                        blurScreenshots: false,
                        idleReminder: 3
                    }
                })
            );

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toEqual({
                screenshotCapture: true,
                screenshotIntervalMinutes: 15,
                blurScreenshots: false,
                idleReminderMinutes: 3,
                usbMonitoring: false,
                gitRemoteMonitoring: false
            });

            expect(fetchMock.mock.calls[0][0]).toContain(
                '/api/organizations/atlas-labs/monitoring-settings'
            );
            expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
        });

        it.each([
            ['the server has not shipped the field yet', undefined],
            ['it arrives as zero', 0],
            ['it arrives negative', -5],
            ['it arrives as a string', '5'],
            ['it arrives as null', null]
        ])('falls back to the five-minute default when %s', async (_label, idleReminder) => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    monitoringSettings: {
                        screenshotCapture: true,
                        screenshotInterval: 10,
                        blurScreenshots: false,
                        idleReminder
                    }
                })
            );

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toMatchObject(
                { idleReminderMinutes: 5 }
            );
        });

        it.each([true, false])('passes usbMonitoring %s through', async (usbMonitoring) => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    monitoringSettings: {
                        screenshotCapture: true,
                        screenshotInterval: 10,
                        blurScreenshots: false,
                        idleReminder: 5,
                        usbMonitoring
                    }
                })
            );

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toMatchObject(
                { usbMonitoring }
            );
        });

        it('treats a missing usbMonitoring as off, since the server does not support USB yet', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    monitoringSettings: {
                        screenshotCapture: true,
                        screenshotInterval: 10,
                        blurScreenshots: false,
                        idleReminder: 5
                    }
                })
            );

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toMatchObject(
                { usbMonitoring: false }
            );
        });

        it.each([true, false])(
            'passes gitRemoteMonitoring %s through',
            async (gitRemoteMonitoring) => {
                fetchMock.mockResolvedValue(
                    jsonResponse({
                        monitoringSettings: {
                            screenshotCapture: true,
                            screenshotInterval: 10,
                            blurScreenshots: false,
                            idleReminder: 5,
                            gitRemoteMonitoring
                        }
                    })
                );

                await expect(
                    fetchMonitoringSettings('token-123', 'atlas-labs')
                ).resolves.toMatchObject({ gitRemoteMonitoring });
            }
        );

        it('treats a missing or non-boolean gitRemoteMonitoring as off', async () => {
            fetchMock.mockResolvedValue(
                jsonResponse({
                    monitoringSettings: {
                        screenshotCapture: true,
                        screenshotInterval: 10,
                        blurScreenshots: false,
                        idleReminder: 5,
                        gitRemoteMonitoring: 'true'
                    }
                })
            );

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toMatchObject(
                { gitRemoteMonitoring: false }
            );
        });

        it('returns null on failure instead of throwing', async () => {
            fetchMock.mockResolvedValue(jsonResponse({}, 403));

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toBeNull();
        });

        it('returns null when the request fails', async () => {
            fetchMock.mockRejectedValue(new Error('offline'));

            await expect(fetchMonitoringSettings('token-123', 'atlas-labs')).resolves.toBeNull();
        });
    });
    describe('field shape', () => {
        function formOf(): FormData {
            return fetchMock.mock.calls[0][1].body as FormData;
        }

        beforeEach(() => {
            fetchMock.mockResolvedValue(
                jsonResponse(
                    {
                        client_id: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
                        monitoringSettings: {
                            screenshotCapture: true,
                            screenshotInterval: 10,
                            blurScreenshots: false
                        }
                    },
                    202
                )
            );
        });

        it('sends nothing about the member beyond the fields the contract declares', async () => {
            await uploadQueuedScreenshot('token-123', entry(), Buffer.from([1]));

            expect([...formOf().keys()].sort()).toEqual([
                'captured_at',
                'client_id',
                'display_index',
                'image'
            ]);
        });
    });
});
