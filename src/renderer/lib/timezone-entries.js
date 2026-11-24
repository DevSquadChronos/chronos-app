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

const OFFSET_PATTERN = /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/;

function offsetMinutes(zone, now) {
    try {
        const part = new Intl.DateTimeFormat('en-US', {
            timeZone: zone,
            timeZoneName: 'longOffset'
        })
            .formatToParts(now)
            .find((item) => item.type === 'timeZoneName');
        const match = OFFSET_PATTERN.exec(part?.value ?? '');

        if (!match) {
            return null;
        }

        if (!match[1]) {
            return 0;
        }

        const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);

        return match[1] === '-' ? -minutes : minutes;
    } catch {
        return null;
    }
}

function formatOffset(minutes) {
    const sign = minutes < 0 ? '-' : '+';
    const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0');
    const rest = String(Math.abs(minutes) % 60).padStart(2, '0');

    return `UTC ${sign}${hours}:${rest}`;
}

function placeName(zone) {
    const segments = zone.split('/');

    if (segments.length < 2) {
        return zone.replaceAll('_', ' ');
    }

    return `${segments.at(-1).replaceAll('_', ' ')}, ${segments[0].replaceAll('_', ' ')}`;
}

function zoneDisplay(zone, now) {
    const minutes = offsetMinutes(zone, now);

    if (minutes === null) {
        return { label: zone, minutes: 0 };
    }

    return { label: `(${formatOffset(minutes)}) ${placeName(zone)}`, minutes };
}

function zoneEntry(zone, { isYours, selected }, now) {
    const { label, minutes } = zoneDisplay(zone, now);

    return {
        id: zone,
        value: zone,
        label,
        offsetMinutes: minutes,
        searchText: `${zone} ${zone.replaceAll('_', ' ')}`,
        isOrganizationDefault: false,
        isYours,
        selected
    };
}

function byOffset(first, second) {
    return first.offsetMinutes - second.offsetMinutes || first.label.localeCompare(second.label);
}

export function buildTimezoneEntries({ state, systemZone, zones, now = new Date() }) {
    const { custom, organization } = state;
    const followsOrganization = custom === null || custom === organization;
    const hasSystemEntry = Boolean(systemZone) && systemZone !== organization;
    const organizationDisplay = zoneDisplay(organization, now);
    const organizationEntry = {
        id: ORGANIZATION_DEFAULT_ID,
        value: null,
        label: organizationDisplay.label,
        offsetMinutes: organizationDisplay.minutes,
        searchText: `${organization} ${organization.replaceAll('_', ' ')}`,
        isOrganizationDefault: true,
        isYours: systemZone === organization,
        selected: followsOrganization
    };
    const others = [];

    if (hasSystemEntry) {
        others.push(zoneEntry(systemZone, { isYours: true, selected: custom === systemZone }, now));
    }

    for (const zone of zones) {
        if (zone !== organization && zone !== systemZone) {
            others.push(zoneEntry(zone, { isYours: false, selected: custom === zone }, now));
        }
    }

    if (!organizationEntry.selected && !others.some((entry) => entry.selected)) {
        others.push(zoneEntry(custom, { isYours: false, selected: true }, now));
    }

    return [organizationEntry, ...others.sort(byOffset)];
}
