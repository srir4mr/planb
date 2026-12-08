import { getDb, type OutboxEntry } from "@/lib/garage/db/dexie";
import type { SyncTableName } from "@/lib/garage/types";

/** Queue rows for upload. Call inside the same Dexie transaction as the write. */
export async function enqueue(table: SyncTableName, rowIds: string[]): Promise<void> {
  const queuedAt = new Date().toISOString();
  await getDb().outbox.bulkAdd(rowIds.map<OutboxEntry>((rowId) => ({ table, rowId, queuedAt })));
}

export async function pendingCount(): Promise<number> {
  return getDb().outbox.count();
}

/** Newer of two ISO timestamps, tolerant of `Z` vs `+00:00` and µs precision. */
export function isNewer(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a) return false;
  if (!b) return true;
  return Date.parse(a) > Date.parse(b);
}
