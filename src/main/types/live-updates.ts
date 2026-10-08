export interface LiveUpdatesHandlers {
    onChanged: (organizationSlug: string | null) => void;
    onSessionInvalid: () => void;
}
