import { useEffect, useState } from 'react';

export default function AboutCard() {
    const [info, setInfo] = useState(null);

    useEffect(() => {
        let active = true;

        window.api?.getAppInfo().then((next) => {
            if (active) {
                setInfo(next);
            }
        });

        return () => {
            active = false;
        };
    }, []);

    return (
        <section className="space-y-5">
            <h3 className="text-xl leading-none font-medium text-foreground">About</h3>
            <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                    <dt className="font-semibold text-foreground">Name</dt>
                    <dd className="text-muted-foreground">{info?.name ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="font-semibold text-foreground">Version</dt>
                    <dd className="text-muted-foreground">{info?.version ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                    <dt className="font-semibold text-foreground">Copyright</dt>
                    <dd className="text-muted-foreground">{info?.copyright ?? '—'}</dd>
                </div>
            </dl>
        </section>
    );
}
