import { createHmac, timingSafeEqual } from 'node:crypto';
import {
    INTEGRITY_FIELDS,
    INTEGRITY_ID_COLUMN,
    INTEGRITY_OPTIONAL_FIELDS,
    INTEGRITY_TABLES
} from '@/main/constants/integrity';
import type { IntegrityTable } from '@/main/constants/integrity';
import { getDb } from '@/main/services/db';
import { createIntegrityKey, readIntegrityKey } from './key-store';

type RowValues = Record<string, unknown>;

let cachedKey: Buffer | null = null;

function macOf(key: Buffer, table: IntegrityTable, row: RowValues): string {
    const values = INTEGRITY_FIELDS[table].map((column) => row[column]);
    const optional = (INTEGRITY_OPTIONAL_FIELDS[table] ?? [])
        .filter((column) => row[column] != null)
        .map((column) => [column, row[column]]);

    return createHmac('sha256', key)
        .update(JSON.stringify([table, ...values, ...optional]))
        .digest('hex');
}

function sealLegacyRows(key: Buffer): void {
    const db = getDb();

    for (const table of INTEGRITY_TABLES) {
        const rows = db
            .prepare(`SELECT rowid AS row_id, * FROM ${table} WHERE integrity IS NULL`)
            .all() as RowValues[];
        const update = db.prepare(`UPDATE ${table} SET integrity = ? WHERE rowid = ?`);

        for (const row of rows) {
            update.run(macOf(key, table, row), row.row_id as number);
        }
    }
}

function resolveKey(): Buffer | null {
    if (cachedKey) {
        return cachedKey;
    }

    const stored = readIntegrityKey();

    if (stored) {
        cachedKey = stored;

        return stored;
    }

    const created = createIntegrityKey();

    if (!created) {
        return null;
    }

    cachedKey = created;
    sealLegacyRows(created);

    return created;
}

export function sealRow(table: IntegrityTable, row: object): string | null {
    const key = resolveKey();

    return key ? macOf(key, table, row as RowValues) : null;
}

export function isRowIntact(table: IntegrityTable, row: object): boolean {
    const key = resolveKey();

    if (!key) {
        return true;
    }

    const stored = (row as RowValues).integrity;

    if (typeof stored !== 'string') {
        return false;
    }

    const expected = Buffer.from(macOf(key, table, row as RowValues));
    const actual = Buffer.from(stored);

    return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function verifyRow(
    table: IntegrityTable,
    row: object,
    onDiscard?: (row: object) => void
): boolean {
    if (isRowIntact(table, row)) {
        return true;
    }

    const idColumn = INTEGRITY_ID_COLUMN[table];
    const id = (row as RowValues)[idColumn];

    getDb()
        .prepare(`DELETE FROM ${table} WHERE ${idColumn} = ?`)
        .run(id as string);
    onDiscard?.(row);
    console.error('[integrity] row failed verification, discarded', table, String(id));

    return false;
}

export function intactRows<Row extends object>(
    table: IntegrityTable,
    rows: Row[],
    onDiscard?: (row: Row) => void
): Row[] {
    return rows.filter((row) => verifyRow(table, row, onDiscard as (row: object) => void));
}
