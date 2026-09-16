export const SCREEN_RECORDING_STATUS = {
    GRANTED: 'granted',
    DENIED: 'denied'
} as const;

export type ScreenRecordingStatus =
    (typeof SCREEN_RECORDING_STATUS)[keyof typeof SCREEN_RECORDING_STATUS];
