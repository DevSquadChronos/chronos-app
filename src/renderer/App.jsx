import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Moon, Sun } from 'lucide-react';

export default function App() {
    const [dark, setDark] = useState(false);
    const [appInfo, setAppInfo] = useState(null);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark);
    }, [dark]);

    useEffect(() => {
        window.api?.getAppInfo().then(setAppInfo);
    }, []);

    return (
        <main className="flex h-screen flex-col items-center justify-center gap-6 bg-background text-foreground">
            <h1 className="text-4xl font-bold tracking-tight">DevSquad Time Tracker</h1>

            {appInfo && (
                <p className="text-sm text-muted-foreground">
                    v{appInfo.version} — {appInfo.platform}
                </p>
            )}

            {dark ? (
                <Button variant="outline" onClick={() => setDark(false)}>
                    <Sun className="mr-2 h-4 w-4" />
                    Light Mode
                </Button>
            ) : (
                <Button variant="outline" onClick={() => setDark(true)}>
                    <Moon className="mr-2 h-4 w-4" />
                    Dark Mode
                </Button>
            )}
        </main>
    );
}
