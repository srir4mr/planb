import { getDb, getMeta, META, setMeta } from "@/lib/garage/db/dexie";
import { SYNC_TABLES, type SyncTableName } from "@/lib/garage/types";
import { emptyChangeSet, type PushRejection, type SyncTransport } from "@/lib/garage/sync/transport";
import { enqueue } from "@/lib/garage/sync/outbox";

export const MAX_PUSH_ROWS = 500;

async function deviceId(): Promise<string> {
  let id = await getMeta<string | null>(META.deviceId, null);
  if (!id) {
    id = crypto.randomUUID();
    await setMeta(META.deviceId, id);
  }
  return id;
}

/** Upload photos captured offline. A quota rejection detaches the photo; the log itself is kept. */
export async function uploadPendingFiles(transport: SyncTransport): Promise<void> {
  const db = getDb();
  const pending = await db.files.where("uploaded").equals(0).toArray();
  for (const file of pending) {
    const result = await transport.uploadFile(file.path, file.blob);
    if (result === "ok") {
      await db.files.update(file.path, { uploaded: 1 });
    } else if (result === "quota") {
      const now = new Date().toISOString();
      await db.transaction("rw", [db.files, db.service_logs, db.documents, db.outbox], async () => {
        await db.files.delete(file.path);
        const logs = await db.service_logs.filter((l) => l.bill_photo_path === file.path).toArray();
        for (const l of logs) await db.service_logs.update(l.id, { bill_photo_path: null, updated_at: now });
        const docs = await db.documents.filter((d) => d.photo_path === file.path).toArray();
        for (const d of docs) await db.documents.update(d.id, { photo_path: null, updated_at: now });
        if (logs.length) await enqueue("service_logs", logs.map((l) => l.id));
        if (docs.length) await enqueue("documents", docs.map((d) => d.id));
      });
    } else {
      throw new Error("upload failed");
    }
  }
}

/** Drain the outbox in batches of ≤500 unique rows. Returns rows rejected by the server. */
export async function pushOutbox(transport: SyncTransport): Promise<PushRejection[]> {
  const db = getDb();
  const device = await deviceId();
  const allRejected: PushRejection[] = [];

  for (;;) {
    const entries = await db.outbox.orderBy("seq").toArray();
    if (!entries.length) break;

    const chosen = new Map<string, { table: SyncTableName; rowId: string }>();
    const seqs: number[] = [];
    for (const e of entries) {
      const key = `${e.table}:${e.rowId}`;
      if (!chosen.has(key)) {
        if (chosen.size >= MAX_PUSH_ROWS) continue;
        chosen.set(key, { table: e.table, rowId: e.rowId });
      }
      seqs.push(e.seq!);
    }

    const changes = emptyChangeSet();
    for (const table of SYNC_TABLES) {
      const ids = [...chosen.values()].filter((c) => c.table === table).map((c) => c.rowId);
      if (!ids.length) continue;
      const rows = (await db.table(table).bulkGet(ids)).filter(Boolean);
      (changes[table] as unknown[]) = rows.map((r) => {
        const { server_updated_at: _drop, ...rest } = r as Record<string, unknown>;
        return rest;
      });
    }

    const res = await transport.push({ device_id: device, batch_id: crypto.randomUUID(), changes });
    allRejected.push(...res.rejected);
    await db.outbox.bulkDelete(seqs);
  }

  if (allRejected.length) {
    const prev = await getMeta<PushRejection[]>(META.rejected, []);
    await setMeta(META.rejected, [...prev, ...allRejected].slice(-50));
  }
  return allRejected;
}
