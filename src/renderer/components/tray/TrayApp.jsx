import { useEffect, useRef, useState } from 'react';
import useAppLocale from '@/renderer/hooks/use-app-locale';
import useAppTheme from '@/renderer/hooks/use-app-theme';
import useTrayMenu from '@/renderer/hooks/use-tray-menu';
import useTrustedClock from '@/renderer/hooks/use-trusted-clock';
import TrayMenu from './TrayMenu';
import TraySearch from './TraySearch';

const VIEW = { MENU: 'menu', SEARCH: 'search' };

export default function TrayApp() {
    useTrustedClock();
    const { state, shownCount, actions } = useTrayMenu();
    const [view, setView] = useState(VIEW.MENU);

    useAppTheme(shownCount);
    useAppLocale();
    const scrollRef = useRef(null);
    const contentRef = useRef(null);
    const actionsRef = useRef(actions);

    actionsRef.current = actions;

    useEffect(() => {
        const shortcuts = {
            p: () => actionsRef.current.primary(),
            '.': () => actionsRef.current.stop(),
            f: () => setView(VIEW.SEARCH),
            e: () => actionsRef.current.editTime(),
            o: () => actionsRef.current.openWindow(),
            ',': () => actionsRef.current.openWindow(),
            q: () => actionsRef.current.quit()
        };
        const handleKeyDown = (event) => {
            if (event.defaultPrevented) {
                return;
            }

            if (event.key === 'Escape') {
                actionsRef.current.dismiss();

                return;
            }

            const shortcut = event.metaKey && shortcuts[event.key.toLowerCase()];

            if (!shortcut) {
                return;
            }

            event.preventDefault();
            shortcut();
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        setView(VIEW.MENU);
        scrollRef.current?.scrollTo?.(0, 0);
    }, [shownCount]);

    useEffect(() => {
        const content = contentRef.current;

        if (!content) {
            return undefined;
        }

        let lastHeight = 0;
        let frame = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const height = Math.ceil(content.offsetHeight);

                if (height === 0 || height === lastHeight) {
                    return;
                }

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

    const backToMenu = () => setView(VIEW.MENU);

    return (
        <div ref={scrollRef} className="h-screen overflow-x-hidden overflow-y-auto">
            <div ref={contentRef} className="px-3 pb-6">
                {state && view === VIEW.SEARCH && (
                    <TraySearch
                        tasks={state.tasks}
                        onPick={(task) => {
                            backToMenu();
                            actions.pick(task);
                        }}
                        onBack={backToMenu}
                    />
                )}
                {state && view === VIEW.MENU && (
                    <TrayMenu
                        key={shownCount}
                        state={state}
                        actions={actions}
                        onSearch={() => setView(VIEW.SEARCH)}
                    />
                )}
            </div>
        </div>
    );
}
