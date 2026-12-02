/**
 * One step of the local schema, applied once to a db whose `user_version` is
 * below `version`, in a transaction that also stamps `version`.
 */
export interface Migration {
    version: number;
    statements: readonly string[];
}
