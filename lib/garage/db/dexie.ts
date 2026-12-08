import Dexie, { type EntityTable } from "dexie";
import type {
  Bike,
  FuelLog,
  GarageDocument,
  MaintenanceItem,
  OdometerReading,
  Profile,
  ServiceLog,
  ServiceLogItem,
  SyncTableName,
} from "@/lib/garage/types";
import type { CatalogModel } from "@/lib/garage/catalog/schema";

export interface OutboxEntry {
  seq?: number;
  table: SyncTableName;
  rowId: string;
  queuedAt: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

/** Photos captured offline wait here until uploaded to Supabase Storage. */
export interface PendingFile {
  path: string;
  blob: Blob;
  createdAt: string;
  uploaded: 0 | 1;
}

export class GarageDB extends Dexie {
  profiles!: EntityTable<Profile, "id">;
  bikes!: EntityTable<Bike, "id">;
  odometer_readings!: EntityTable<OdometerReading, "id">;
  maintenance_items!: EntityTable<MaintenanceItem, "id">;
  service_logs!: EntityTable<ServiceLog, "id">;
  service_log_items!: EntityTable<ServiceLogItem, "id">;
  documents!: EntityTable<GarageDocument, "id">;
  fuel_logs!: EntityTable<FuelLog, "id">;
  outbox!: EntityTable<OutboxEntry, "seq">;
  meta!: EntityTable<MetaEntry, "key">;
  files!: EntityTable<PendingFile, "path">;
  catalog!: EntityTable<CatalogModel, "id">;

  constructor(name = "planb-garage") {
    super(name);
    this.version(1).stores({
      profiles: "id",
      bikes: "id, user_id",
      odometer_readings: "id, bike_id, [bike_id+recorded_on]",
      maintenance_items: "id, bike_id",
      service_logs: "id, bike_id, done_on",
      service_log_items: "id, service_log_id",
      documents: "id, bike_id, expires_on",
      fuel_logs: "id, bike_id, filled_on",
      outbox: "++seq, [table+rowId]",
      meta: "key",
      files: "path, uploaded",
      catalog: "id",
    });
  }
}

let instance: GarageDB | null = null;

export function getDb(): GarageDB {
  if (!instance) instance = new GarageDB();
  return instance;
}

/** Test hook: swap the database (fake-indexeddb). */
export function setDb(db: GarageDB | null) {
  instance = db;
}

export const META = {
  userId: "userId",
  cursor: "syncCursor",
  deviceId: "deviceId",
  entitlement: "entitlement",
  paywallEnabled: "paywallEnabled",
  catalogVersion: "catalogVersion",
  lastSyncAt: "lastSyncAt",
  rejected: "rejected",
  softPromptDismissedAt: "softPromptDismissedAt",
  pushPromptDismissedAt: "pushPromptDismissedAt",
  importOffered: "importOffered",
} as const;

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await getDb().meta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await getDb().meta.put({ key, value });
}

/** Wipes every local table (sign-out / account deletion / user switch). */
export async function wipeLocal(): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
