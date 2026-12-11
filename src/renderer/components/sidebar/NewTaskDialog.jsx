import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TASK_CREATE_ERROR_CODE } from '@/contracts/organizations';
import { Button } from '@/renderer/components/ui/button';
import { Input } from '@/renderer/components/ui/input';
import { Label } from '@/renderer/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/renderer/components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle
} from '@/renderer/components/ui/sheet';
import { Spinner } from '@/renderer/components/ui/spinner';
import { Textarea } from '@/renderer/components/ui/textarea';
import { useOrganizations } from '@/renderer/contexts/OrganizationsProvider';
import { useTimerWorkspace } from '@/renderer/contexts/TimerWorkspaceProvider';
import useCreatableProjects from '@/renderer/hooks/use-creatable-projects';

const NAME_MAX_LENGTH = 255;
const DESCRIPTION_MAX_LENGTH = 1000;

function RequiredMark() {
    return (
        <span aria-hidden="true" className="text-red-500">
            *
        </span>
    );
}

function FieldError({ id, children }) {
    if (!children) {
        return null;
    }

    return (
        <p id={id} className="text-xs text-red-600 dark:text-red-400">
            {children}
        </p>
    );
}

function NewTaskForm({ initialName, onClose, onCreate }) {
    const { t } = useTranslation();
    const { activeOrganizationSlug } = useOrganizations();
    const projects = useCreatableProjects(activeOrganizationSlug, true);
    const [title, setTitle] = useState(initialName);
    const [projectId, setProjectId] = useState(null);
    const selectedProject = projects.projects.find((project) => project.id === projectId);
    const [description, setDescription] = useState('');
    const [tried, setTried] = useState(false);
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const [serverErrors, setServerErrors] = useState({});

    const titleError =
        serverErrors.title ?? (tried && !title.trim() ? t('Enter a task name.') : null);
    const projectError =
        serverErrors.projectId ??
        (tried && !projectId ? t('Choose a project for this task.') : null);
    const descriptionError = serverErrors.description ?? null;

    function clearServerError(field) {
        setServerErrors(({ [field]: _removed, ...rest }) => rest);
    }

    async function handleSubmit(event) {
        event.preventDefault();

        if (saving) {
            return;
        }

        setTried(true);

        if (!title.trim() || !projectId) {
            return;
        }

        setSaving(true);
        setFailed(false);

        const trimmedDescription = description.trim();
        const result = await onCreate({
            title: title.trim(),
            projectId,
            ...(trimmedDescription ? { description: trimmedDescription } : {})
        });

        if (result.ok) {
            return;
        }

        setSaving(false);

        const fields = result.error?.fields ?? {};

        if (
            result.error?.code === TASK_CREATE_ERROR_CODE.VALIDATION_FAILED &&
            Object.keys(fields).length > 0
        ) {
            setServerErrors(fields);

            return;
        }

        setFailed(true);
    }

    function preventCloseWhileSaving(event) {
        if (saving) {
            event.preventDefault();
        }
    }

    return (
        <SheetContent
            side="right"
            onEscapeKeyDown={preventCloseWhileSaving}
            onInteractOutside={preventCloseWhileSaving}
            className="inset-y-3 right-3 h-auto w-[min(480px,calc(100vw-24px))] gap-0 rounded-[20px] border border-line-strong bg-card shadow-xl motion-reduce:animate-none sm:max-w-none"
        >
            <SheetHeader className="gap-1 border-b border-border px-6 pt-6 pb-5">
                <SheetTitle className="pr-10 text-xl font-extrabold tracking-[-0.01em] text-ink">
                    {t('New task')}
                </SheetTitle>
                <SheetDescription className="text-ink-muted">
                    {t("It will be pinned to today's plan.")}
                </SheetDescription>
            </SheetHeader>

            <form noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="new-task-title">
                            {t('Task name')}
                            <RequiredMark />
                        </Label>
                        <Input
                            id="new-task-title"
                            autoFocus
                            aria-required="true"
                            aria-invalid={titleError ? true : undefined}
                            aria-describedby={titleError ? 'new-task-title-error' : undefined}
                            maxLength={NAME_MAX_LENGTH}
                            placeholder={t('e.g. Review onboarding copy')}
                            value={title}
                            onChange={(event) => {
                                setTitle(event.target.value);
                                clearServerError('title');
                            }}
                        />
                        <FieldError id="new-task-title-error">{titleError}</FieldError>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="new-task-project">
                            {t('Project')}
                            <RequiredMark />
                        </Label>
                        <Select
                            value={projectId ? String(projectId) : ''}
                            onValueChange={(value) => {
                                setProjectId(Number(value));
                                clearServerError('projectId');
                            }}
                            disabled={projects.status !== 'ready'}
                        >
                            <SelectTrigger
                                id="new-task-project"
                                className="h-11! w-full rounded-full border-input px-4 *:data-[slot=select-value]:min-w-0"
                                aria-required="true"
                                aria-invalid={projectError ? true : undefined}
                                aria-describedby={
                                    projectError ? 'new-task-project-error' : undefined
                                }
                            >
                                <SelectValue
                                    placeholder={
                                        projects.status === 'loading'
                                            ? t('Loading projects…')
                                            : t('Select a project')
                                    }
                                >
                                    {selectedProject && (
                                        <span className="truncate">{selectedProject.name}</span>
                                    )}
                                </SelectValue>
                            </SelectTrigger>
                            <SelectContent
                                position="popper"
                                className="w-(--radix-select-trigger-width)"
                            >
                                {projects.projects.map((project) => (
                                    <SelectItem
                                        key={project.id}
                                        value={String(project.id)}
                                        className="*:[span]:last:min-w-0"
                                    >
                                        <span className="line-clamp-2 break-words">
                                            {project.name}
                                        </span>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {projects.status === 'empty' && (
                            <p className="text-xs text-muted-foreground">
                                {t('No projects available.')}
                            </p>
                        )}
                        {projects.status === 'error' && (
                            <p className="flex items-center gap-2 text-xs text-muted-foreground">
                                {t("Couldn't load your projects.")}
                                <Button
                                    type="button"
                                    variant="link"
                                    size="sm"
                                    className="h-auto p-0 text-xs"
                                    onClick={projects.retry}
                                >
                                    {t('Try again')}
                                </Button>
                            </p>
                        )}
                        <FieldError id="new-task-project-error">{projectError}</FieldError>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="new-task-description">{t('Description')}</Label>
                        <Textarea
                            id="new-task-description"
                            className="rounded-2xl border-input px-4"
                            maxLength={DESCRIPTION_MAX_LENGTH}
                            placeholder={t('e.g. Notes or acceptance criteria')}
                            aria-invalid={descriptionError ? true : undefined}
                            aria-describedby={
                                descriptionError ? 'new-task-description-error' : undefined
                            }
                            value={description}
                            onChange={(event) => {
                                setDescription(event.target.value);
                                clearServerError('description');
                            }}
                        />
                        <FieldError id="new-task-description-error">{descriptionError}</FieldError>
                    </div>

                    {failed && (
                        <p role="alert" className="text-sm text-danger-ink">
                            {t("Couldn't create the task. Try again.")}
                        </p>
                    )}
                </div>

                <SheetFooter className="mt-0 flex-row justify-end gap-2 border-t border-border px-6 py-4">
                    <Button
                        type="button"
                        variant="outline-neutral"
                        disabled={saving}
                        onClick={onClose}
                    >
                        {t('Cancel')}
                    </Button>
                    <Button type="submit" disabled={saving}>
                        {saving && <Spinner aria-hidden="true" />}
                        {t('Create task')}
                    </Button>
                </SheetFooter>
            </form>
        </SheetContent>
    );
}

export default function NewTaskDialog() {
    const { newTask } = useTimerWorkspace();
    const { open, initialName, close, create } = newTask;

    return (
        <Sheet open={open} onOpenChange={(next) => !next && close()}>
            {open && <NewTaskForm initialName={initialName} onClose={close} onCreate={create} />}
        </Sheet>
    );
}
