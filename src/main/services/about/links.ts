export function repositoryUrl(): string | null {
    const value = process.env.CHRONOS_REPOSITORY_URL;

    if (!value) {
        return null;
    }

    try {
        const url = new URL(value);

        return url.protocol === 'https:' && url.hostname === 'github.com' ? value : null;
    } catch {
        return null;
    }
}

export function licenseUrl(): string | null {
    const repository = repositoryUrl();

    return repository === null ? null : `${repository}/blob/HEAD/LICENSE`;
}
