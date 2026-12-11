import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/renderer/components/ui/input';
import { Label } from '@/renderer/components/ui/label';
import { Switch } from '@/renderer/components/ui/switch';
import useTrackReminderSettings from '@/renderer/hooks/use-track-reminder-settings';

const MIN_MINUTES = 1;
const MAX_MINUTES = 120;

function parseMinutes(raw) {
    if (!/^\d+$/.test(raw.trim())) {
        return null;
    }

    const value = Number(raw);

    return value >= MIN_MINUTES && value <= MAX_MINUTES ? value : null;
}

export default function RemindersCard() {
    const { t } = useTranslation();
    const { settings, setEnabled, setFirstReminderMinutes } = useTrackReminderSettings();
    const [draft, setDraft] = useState('');
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState(false);

    const confirmedMinutes = settings?.firstReminderMinutes;

    useEffect(() => {
        if (!editing && confirmedMinutes !== undefined) {
            setDraft(String(confirmedMinutes));
        }
    }, [confirmedMinutes, editing]);

    async function commit(blurred) {
        if (confirmedMinutes === undefined) {
            return;
        }

        const parsed = parseMinutes(draft);

        if (parsed === null) {
            if (blurred) {
                setDraft(String(confirmedMinutes));
                setError(false);
            } else {
                setError(true);
            }

            return;
        }

        setError(false);

        if (parsed === confirmedMinutes) {
            setDraft(String(parsed));

            return;
        }

        const settled = await setFirstReminderMinutes(parsed);

        if (settled !== undefined) {
            setDraft(String(settled));
        }
    }

    return (
        <section className="space-y-5">
            <h3 className="text-xl leading-none font-medium text-foreground">{t('Reminders')}</h3>

            <div className="flex items-start justify-between gap-3">
                <Label htmlFor="track-reminder-enabled" className="grid gap-0.5">
                    <span className="text-sm font-semibold">{t('Remind me to track time')}</span>
                    <span className="text-sm leading-relaxed font-normal text-muted-foreground">
                        {t("A gentle nudge when you're working without a timer running.")}
                    </span>
                </Label>
                <Switch
                    id="track-reminder-enabled"
                    checked={settings?.enabled === true}
                    disabled={settings === null}
                    onCheckedChange={setEnabled}
                    className="mt-0.5"
                />
            </div>

            <div className="space-y-2.5">
                <Label htmlFor="track-reminder-minutes" className="text-sm font-semibold">
                    {t('Remind me after')}
                </Label>
                <div className="flex items-center gap-2">
                    <Input
                        id="track-reminder-minutes"
                        type="number"
                        inputMode="numeric"
                        min={MIN_MINUTES}
                        max={MAX_MINUTES}
                        step={1}
                        className="w-20"
                        value={draft}
                        disabled={settings?.enabled !== true}
                        aria-invalid={error}
                        aria-describedby={
                            error
                                ? 'track-reminder-minutes-help track-reminder-minutes-error'
                                : 'track-reminder-minutes-help'
                        }
                        onFocus={() => setEditing(true)}
                        onChange={(event) => {
                            setDraft(event.target.value);
                            setError(parseMinutes(event.target.value) === null);
                        }}
                        onKeyDown={(event) => {
                            if (event.key !== 'Enter') {
                                return;
                            }

                            event.preventDefault();
                            commit(false);
                        }}
                        onBlur={() => {
                            setEditing(false);
                            commit(true);
                        }}
                    />
                    <span className="text-sm text-muted-foreground">{t('minutes')}</span>
                </div>
                <p
                    id="track-reminder-minutes-help"
                    className="text-sm leading-relaxed text-muted-foreground"
                >
                    {t(
                        'of working without a timer running. You will be reminded once, then again after you stop tracking.'
                    )}
                </p>
                {error && (
                    <p
                        id="track-reminder-minutes-error"
                        role="alert"
                        className="text-sm text-destructive"
                    >
                        {t('Enter a whole number from {{min}} to {{max}}.', {
                            min: MIN_MINUTES,
                            max: MAX_MINUTES
                        })}
                    </p>
                )}
            </div>
        </section>
    );
}
