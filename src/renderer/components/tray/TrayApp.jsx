import { useEffect, useRef } from 'react';
import useAppTheme from '@/renderer/hooks/use-app-theme';
import useTrayMenu from '@/renderer/hooks/use-tray-menu';
import TrayMenu from './TrayMenu';

export default function TrayApp() {
    const { state, shownCount, flyoutSide, actions } = useTrayMenu();

    useAppTheme(shownCount);
    const scrollRef = useRef(null);
    const contentRef = useRef(null);
    const dismissRef = useRef(actions.dismiss);

    dismissRef.current = actions.dismiss;

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') dismissRef.current();
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        scrollRef.current?.scrollTo?.(0, 0);
    }, [shownCount]);

    useEffect(() => {
        const content = contentRef.current;
        if (!content) return undefined;

        let lastHeight = 0;
        let frame = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const height = Math.ceil(content.offsetHeight);

                if (height === 0 || height === lastHeight) return;

                lastHeight = height;
                window.api?.tray.setHeight(height);
            });
        });

        observer.observe(content);

        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
        };
    }, []);

    return (
        <div ref={scrollRef} className="h-screen overflow-x-hidden overflow-y-auto">
            <div ref={contentRef} className="px-3 pb-6">
                {state && (
                    <TrayMenu
                        key={shownCount}
                        state={state}
                        actions={actions}
                        flyoutSide={flyoutSide}
                    />
                )}
            </div>
        </div>
    );
}
