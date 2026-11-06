import type { StrippedUrl } from '@/main/types/git-remotes';

const USERINFO = /^([a-z][a-z0-9+.-]*:\/\/)([^/@]*)@/i;
const KEEPS_USERNAME = new Set(['ssh://', 'git+ssh://']);

export function stripUrlCredentials(url: string): StrippedUrl {
    return url.replace(USERINFO, (_match, scheme: string, userinfo: string) =>
        KEEPS_USERNAME.has(scheme.toLowerCase()) ? `${scheme}${userinfo.split(':')[0]}@` : scheme
    ) as StrippedUrl;
}
