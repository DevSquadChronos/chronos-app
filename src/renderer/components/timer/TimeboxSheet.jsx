import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TIMEBOX_ERROR_CODE } from '@/contracts/timebox';
import { TIMEBOX_LIMIT_OPTIONS_MIN, formatTimeboxMinutes } from '@/helpers/timebox';
import { Button } from '@/renderer/components/ui/button';
import { Checkbox } from '@/renderer/components/ui/checkbox';
import { Label } from '@/renderer/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/renderer/components/ui/radio-group';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/renderer/components/ui/select';
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetDescription,
    SheetTitle
} from '@/renderer/components/ui/sheet';
import { Spinner } from '@/renderer/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/renderer/components/ui/toggle-group';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import { formatDurationShort } from '@/renderer/lib/utils';

const DEFAULT_LIMIT_MIN = 60;

const COUNTS_OPTIONS = [
    {
        value: 'today',
        labelKey: 'timer.timebox.countsTodayLabel',
        hintKey: 'timer.timebox.countsTodayHint'
    },
    {
        value: 'all_time',
        labelKey: 'timer.timebox.countsAllTimeLabel',
        hintKey: 'timer.timebox.countsAllTimeHint'
    }
];

const ON_LIMIT_OPTIONS = [
    {
        value: 'notify',
        labelKey: 'timer.timebox.onLimitNotifyLabel',
        descriptionKey: 'timer.timebox.onLimitNotifyDescription'
    },
    {
        value: 'notify_and_pause',
        labelKey: 'timer.timebox.onLimitNotifyPauseLabel',
        descriptionKey: 'timer.timebox.onLimitNotifyPauseDescription'
    }
];

function formFor(task) {
    const box = task?.timebox;

    return box
        ? {
              limitMin: box.limitSeconds / 60,
              counts: box.counts,
              onLimit: box.onLimit,
              warnBeforeLimit: box.warnBeforeLimit
          }
        : null;
}

const BLANK_FORM = {
    limitMin: DEFAULT_LIMIT_MIN,
    counts: 'today',
    onLimit: 'notify',
    warnBeforeLimit: true
};

function RequiredMark() {
    return (
        <span aria-hidden="true" className="text-red-500">
            *
        </span>
    );
}

function FieldHint({ id, error, children }) {
    if (error) {
        return (
            <p id={id} className="text-xs text-red-600 dark:text-red-400">
                {error}
            </p>
        );
    }

    return (
        <p id={id} className="text-xs text-muted-foreground">
            {children}
        </p>
    );
}

function orderedTasks(tasks, isPinned) {
    return [
        ...tasks.filter((task) => isPinned(task.id)),
        ...tasks.filter((task) => !isPinned(task.id))
    ];
}

function TimeboxForm({ initialTaskId }) {
    const { t } = useTranslation();
    const { taskList, todayPlan, timebox } = useTimerWorkspace();
    const { tasks } = taskList;
    const [taskId, setTaskId] = useState(initialTaskId);
    const task = tasks.find((candidate) => candidate.id === taskId) ?? null;
    const [form, setForm] = useState(() => formFor(task) ?? BLANK_FORM);
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const [removedNotice, setRemovedNotice] = useState(false);
    const [serverErrors, setServerErrors] = useState({});

    const editing = Boolean(task?.timebox);
    const usedMs = task ? timebox.usedMs(task, form.counts) : 0;
    const pastLimit = Boolean(task) && form.limitMin * 60_000 <= usedMs;
    const limitOptions = TIMEBOX_LIMIT_OPTIONS_MIN.includes(form.limitMin)
        ? TIMEBOX_LIMIT_OPTIONS_MIN
        : [...TIMEBOX_LIMIT_OPTIONS_MIN, form.limitMin].sort((a, b) => a - b);
    const countsHintKey = COUNTS_OPTIONS.find((option) => option.value === form.counts)?.hintKey;
    const footerMeta = task
        ? t(
              form.counts === 'today'
                  ? 'timer.timebox.footerTrackedToday'
                  : 'timer.timebox.footerTrackedTotal',
              { duration: formatDurationShort(usedMs) || '0m' }
          )
        : null;

    function update(patch) {
        setForm((current) => ({ ...current, ...patch }));
        setServerErrors({});
        setFailed(false);
    }

    function pickTask(value) {
        const nextId = Number(value);
        const next = tasks.find((candidate) => candidate.id === nextId);

        setTaskId(nextId);
        setForm((current) => formFor(next) ?? current);
        setServerErrors({});
        setFailed(false);
        setRemovedNotice(false);
    }

    function applyFailure(result) {
        const fields = result.error?.fields ?? {};

        if (result.error?.code === TIMEBOX_ERROR_CODE.NOT_FOUND) {
            setRemovedNotice(true);

            return;
        }

        if (
            result.error?.code === TIMEBOX_ERROR_CODE.VALIDATION_FAILED &&
            Object.keys(fields).length > 0
        ) {
            setServerErrors(fields);

            return;
        }

        setFailed(true);
    }

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving || !task) {
            return;
        }

        setSaving(true);
        setFailed(false);
        setRemovedNotice(false);

        const result = await timebox.save(task.id, {
            limitSeconds: form.limitMin * 60,
            counts: form.counts,
            onLimit: form.onLimit,
            warnBeforeLimit: form.warnBeforeLimit
        });

        setSaving(false);

        if (!result.ok) {
            applyFailure(result);
        }
    }

    async function handleRemove() {
        if (saving || !task) {
            return;
        }

        setSaving(true);
        setFailed(false);

        const result = await timebox.remove(task.id);

        setSaving(false);

        if (!result.ok) {
            setFailed(true);
        }
    }

    function preventCloseWhileSaving(event) {
        if (saving) {
            event.preventDefault();
        }
    }

    return (
        <SheetContent
            side="right"
            showCloseButton={false}
            onEscapeKeyDown={preventCloseWhileSaving}
            onInteractOutside={preventCloseWhileSaving}
            className="inset-y-auto top-3 right-3 bottom-3 h-auto w-[min(480px,calc(100vw-24px))] gap-0 overflow-hidden rounded-2xl border bg-popover/95 p-0 text-popover-foreground shadow-popup backdrop-blur-md sm:max-w-none"
        >
            <form noValidate onSubmit={handleSubmit} className="flex h-full min-h-0 flex-col">
                <div className="flex items-start gap-4 px-6 pt-6 pb-4">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <SheetTitle className="text-xl leading-7 font-extrabold tracking-tight">
                            {editing
                                ? t('timer.timebox.editTimebox')
                                : t('timer.timebox.setTimebox')}
                        </SheetTitle>
                        <SheetDescription className="text-sm text-pretty text-muted-foreground">
                            {t('timer.timebox.sheetDescription')}
                        </SheetDescription>
                    </div>
                    <SheetClose asChild>
                        <Button
                            type="button"
                            variant="outline-neutral"
                            size="icon-sm"
                            aria-label={t('timer.timebox.close')}
                            disabled={saving}
                            className="btn-ghost border-0"
                        >
                            <X aria-hidden="true" />
                        </Button>
                    </SheetClose>
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pt-2 pb-6">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="timebox-task">
                            {t('timer.timebox.taskLabel')}
                            <RequiredMark />
                        </Label>
                        <Select value={taskId ? String(taskId) : ''} onValueChange={pickTask}>
                            <SelectTrigger
                                id="timebox-task"
                                className="w-full"
                                aria-required="true"
                                aria-invalid={serverErrors.taskId ? true : undefined}
                                aria-describedby={
                                    serverErrors.taskId ? 'timebox-task-error' : undefined
                                }
                            >
                                <SelectValue placeholder={t('timer.timebox.taskPlaceholder')} />
                            </SelectTrigger>
                            <SelectContent>
                                {orderedTasks(tasks, todayPlan.isPinned).map((candidate) => (
                                    <SelectItem key={candidate.id} value={String(candidate.id)}>
                                        {candidate.title} · {candidate.project.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {serverErrors.taskId && (
                            <FieldHint id="timebox-task-error" error={serverErrors.taskId} />
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="timebox-limit">
                            {t('timer.timebox.limitLabel')}
                            <RequiredMark />
                        </Label>
                        <Select
                            value={String(form.limitMin)}
                            onValueChange={(value) => update({ limitMin: Number(value) })}
                        >
                            <SelectTrigger
                                id="timebox-limit"
                                className="w-full"
                                aria-required="true"
                                aria-invalid={serverErrors.limitSeconds ? true : undefined}
                                aria-describedby="timebox-limit-hint"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {limitOptions.map((minutes) => (
                                    <SelectItem key={minutes} value={String(minutes)}>
                                        {formatTimeboxMinutes(minutes)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FieldHint id="timebox-limit-hint" error={serverErrors.limitSeconds}>
                            {pastLimit
                                ? t('timer.timebox.limitHintPast')
                                : t('timer.timebox.limitHint')}
                        </FieldHint>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label id="timebox-counts-label">{t('timer.timebox.countsLabel')}</Label>
                        <ToggleGroup
                            type="single"
                            spacing={1}
                            value={form.counts}
                            onValueChange={(value) => value && update({ counts: value })}
                            aria-labelledby="timebox-counts-label"
                            aria-describedby="timebox-counts-hint"
                            className="gap-0.5 rounded-2xl border border-border bg-card p-1"
                        >
                            {COUNTS_OPTIONS.map((option) => (
                                <ToggleGroupItem
                                    key={option.value}
                                    value={option.value}
                                    className="h-8 rounded-xl px-3 text-[13px] font-medium text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-indigo-700 data-[state=on]:font-semibold data-[state=on]:text-white dark:data-[state=on]:bg-indigo-500"
                                >
                                    {t(option.labelKey)}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        <FieldHint id="timebox-counts-hint" error={serverErrors.counts}>
                            {countsHintKey ? t(countsHintKey) : null}
                        </FieldHint>
                    </div>

                    <div className="flex flex-col gap-2.5">
                        <Label id="timebox-on-limit-label">{t('timer.timebox.onLimitLabel')}</Label>
                        <RadioGroup
                            value={form.onLimit}
                            onValueChange={(value) => update({ onLimit: value })}
                            aria-labelledby="timebox-on-limit-label"
                            className="gap-3"
                        >
                            {ON_LIMIT_OPTIONS.map((option) => (
                                <div key={option.value} className="flex items-start gap-3">
                                    <RadioGroupItem
                                        id={`timebox-on-limit-${option.value}`}
                                        value={option.value}
                                        aria-describedby={`timebox-on-limit-${option.value}-description`}
                                        className="mt-0.5"
                                    />
                                    <div className="flex flex-col gap-0.5">
                                        <Label
                                            htmlFor={`timebox-on-limit-${option.value}`}
                                            className="font-medium"
                                        >
                                            {t(option.labelKey)}
                                        </Label>
                                        <p
                                            id={`timebox-on-limit-${option.value}-description`}
                                            className="text-xs text-muted-foreground"
                                        >
                                            {t(option.descriptionKey)}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </RadioGroup>
                    </div>

                    <div className="flex items-center gap-3">
                        <Checkbox
                            id="timebox-warn"
                            checked={form.warnBeforeLimit}
                            onCheckedChange={(checked) =>
                                update({ warnBeforeLimit: checked === true })
                            }
                        />
                        <Label htmlFor="timebox-warn" className="font-medium">
                            {t('timer.timebox.warnLabel')}
                        </Label>
                    </div>

                    {editing && (
                        <div className="flex">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={saving}
                                onClick={handleRemove}
                                className="text-danger-400 hover:bg-danger-400/10 hover:text-danger-500 dark:text-danger-300"
                            >
                                <Trash2 aria-hidden="true" />
                                {t('timer.timebox.removeButton')}
                            </Button>
                        </div>
                    )}

                    {removedNotice && (
                        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                            {t('timer.timebox.removedNotice')}
                        </p>
                    )}

                    {failed && (
                        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                            {t('timer.timebox.saveFailed')}
                        </p>
                    )}
                </div>

                <div className="flex items-center gap-3 border-t border-border px-6 py-4">
                    {footerMeta && (
                        <span className="text-xs text-muted-foreground">{footerMeta}</span>
                    )}
                    <span className="ml-auto flex gap-2">
                        <SheetClose asChild>
                            <Button type="button" variant="outline-neutral" disabled={saving}>
                                {t('timer.timebox.cancel')}
                            </Button>
                        </SheetClose>
                        <Button type="submit" disabled={saving || !task}>
                            {saving && <Spinner aria-hidden="true" />}
                            {editing
                                ? t('timer.timebox.saveTimebox')
                                : t('timer.timebox.setTimebox')}
                        </Button>
                    </span>
                </div>
            </form>
        </SheetContent>
    );
}

export default function TimeboxSheet() {
    const { timebox } = useTimerWorkspace();
    const { sheet, close } = timebox;

    return (
        <Sheet open={sheet.open} onOpenChange={(next) => !next && close()}>
            {sheet.open && <TimeboxForm initialTaskId={sheet.taskId} />}
        </Sheet>
    );
}
