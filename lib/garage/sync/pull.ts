import { getDb, getMeta, META, setMeta } from "@/lib/garage/db/dexie";
import { SYNC_TABLES } from "@/lib/garage/types";
import type { ChangeSet, SyncTransport } from "@/lib/garage/sync/transport";
import { isNewer } from "@/lib/garage/sync/outbox";

const MAX_PAGES = 50;

/** Apply server rows with last-write-wins on `updated_at`. Local rows with unsent edits win ties. */
export async function applyChanges(changes: ChangeSet): Promise<number> {
  const db = getDb();
  let written = 0;
  const tables = SYNC_TABLES.map((t) => db.table(t));
  await db.transaction("rw", [...tables, db.outbox], async () => {
    for (const table of SYNC_TABLES) {
      const incoming = (changes[table] ?? []) as unknown as Array<Record<string, unknown> & { id: string; updated_at: string }>;
      if (!incoming.length) continue;
      const local = await db.table(table).bulkGet(incoming.map((r) => r.id));
      const toPut: unknown[] = [];
      for (let i = 0; i < incoming.length; i++) {
        const { server_updated_at: _s, created_at: _c, ...row } = incoming[i];
        const existing = local[i] as { updated_at: string } | undefined;
        if (!existing || !isNewer(existing.updated_at, row.updated_at as string)) {
          if (existing && Date.parse(existing.updated_at) === Date.parse(row.updated_at as string)) {
            const pending = await db.outbox.where("[table+rowId]").equals([table, row.id as string]).count();
            if (pending) continue;
          }
          toPut.push(row);
        }
      }
      if (toPut.length) {
        await db.table(table).bulkPut(toPut);
        written += toPut.length;
      }
    }
  });
  return written;
}

export async function pullChanges(transport: SyncTransport): Promise<void> {
  let since = await getMeta<string | null>(META.cursor, null);
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await transport.pull(since);
    await applyChanges(res.changes);
    await setMeta(META.entitlement, res.entitlement);
    await setMeta(META.paywallEnabled, res.paywall_enabled);
    since = res.server_time;
    await setMeta(META.cursor, since);

    const localCatalog = await getMeta<number>(META.catalogVersion, 0);
    if (res.catalog_version > localCatalog) {
      const models = await transport.fetchCatalog(localCatalog);
      if (models.length) await getDb().catalog.bulkPut(models);
      await setMeta(META.catalogVersion, res.catalog_version);
    }
    if (!res.has_more) break;
  }
}
