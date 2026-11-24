export const ORGANIZATION_DEFAULT_ID = 'organization-default';

const ERROR_MESSAGES = {
    invalid_timezone: 'That timezone is not accepted. Choose another one.',
    forbidden: 'You are not an active member of this organization.',
    not_found: 'This organization could not be found.',
    rate_limited: 'Too many requests. Wait a moment and try again.',
    network_error: 'No connection. Check that you are online and try again.',
    session_expired: 'Your session expired. Sign in again to change your timezone.'
};

const FALLBACK_MESSAGE = 'Could not save your timezone. Try again.';

export function timezoneErrorMessage(code) {
    return ERROR_MESSAGES[code] ?? FALLBACK_MESSAGE;
}

export function supportedTimeZones() {
    try {
        return Intl.supportedValuesOf('timeZone');
    } catch {
        return [];
    }
}

function zoneEntry(zone, { isYours, selected }) {
    return {
        id: zone,
        value: zone,
        label: zone,
        isOrganizationDefault: false,
        isYours,
        selected
    };
}

export function buildTimezoneEntries({ state, systemZone, zones }) {
    const { custom, organization } = state;
    const followsOrganization = custom === null || custom === organization;
    const hasSystemEntry = Boolean(systemZone) && systemZone !== organization;
    const entries = [
        {
            id: ORGANIZATION_DEFAULT_ID,
            value: null,
            label: `Organization default (${organization})`,
            isOrganizationDefault: true,
            isYours: systemZone === organization,
            selected: followsOrganization
        }
    ];

    if (hasSystemEntry) {
        entries.push(zoneEntry(systemZone, { isYours: true, selected: custom === systemZone }));
    }

    for (const zone of zones) {
        if (zone !== organization && zone !== systemZone) {
            entries.push(zoneEntry(zone, { isYours: false, selected: custom === zone }));
        }
    }

    if (!entries.some((entry) => entry.selected)) {
        entries.splice(
            hasSystemEntry ? 2 : 1,
            0,
            zoneEntry(custom, { isYours: false, selected: true })
        );
    }

    return entries;
}
