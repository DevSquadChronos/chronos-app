import { useEffect, useState } from 'react';

export default function useScreenshotWarning() {
    const [warning, setWarning] = useState(null);

    useEffect(() => {
        const unsubscribe = window.api?.screenshot?.onCaptureWarning((value) => setWarning(value));

        return () => unsubscribe?.();
    }, []);

    return warning;
}
