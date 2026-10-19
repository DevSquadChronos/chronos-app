let activeOrganizationSlug: string | null = null;

export function getActiveOrganizationSlug(): string | null {
    return activeOrganizationSlug;
}

export function setActiveOrganizationSlug(slug: string | null): void {
    activeOrganizationSlug = slug;
}
