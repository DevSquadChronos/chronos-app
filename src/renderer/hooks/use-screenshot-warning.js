import useBridgeState from '@/renderer/hooks/use-bridge-state';

export default function useScreenshotWarning() {
    return useBridgeState({
        subscribe: (callback) => window.api?.screenshot?.onCaptureWarning(callback)
    });
}
