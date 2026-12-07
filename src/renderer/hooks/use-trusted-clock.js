import { useEffect } from 'react';
import { startTrustedClock } from '@/renderer/lib/trusted-clock';

export default function useTrustedClock() {
    useEffect(() => startTrustedClock(), []);
}
