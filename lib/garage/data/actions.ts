/**
 * All local writes. Each write lands in IndexedDB first (source of truth on device),
 * is queued in the outbox in the same transaction, then a debounced sync is scheduled.
 */
import { getDb, getMeta, META } from "@/lib/garage/db/dexie";
import { enqueue } from "@/lib/garage/sync/outbox";
import { scheduleSync } from "@/lib/garage/sync/engine";
import { resolveIntervals } from "@/lib/garage/catalog";
import type {
  Bike,
  DocType,
  FuelLog,
  GarageDocument,
  IsoDate,
  ItemCode,
  Locale,
  MaintenanceItem,
  OdometerReading,
  Profile,
  ReadingSource,
  ServiceLog,
  ServiceLogItem,
} from "@/lib/garage/types";

export const CONSENT_VERSION = "2026-12-v1";

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export async function requireUserId(): Promise<string> {
  const id = await getMeta<string | null>(META.userId, null);
  if (!id) throw new Error("Not signed in");
  return id;
}

function reading(userId: string, bikeId: string, km: number, recordedOn: IsoDate, source: ReadingSource, isMeterReset = false): OdometerReading {
  return { id: uuid(), user_id: userId, bike_id: bikeId, km, recorded_on: recordedOn, source, is_meter_reset: isMeterReset, updated_at: now(), deleted_at: null };
}

export async function saveProfile(input: { locale: Locale; defaultDailyKm: number; consentAt?: string }): Promise<Profile> {
  const userId = await requireUserId();
  const db = getDb();
  const existing = await db.profiles.get(userId);
  const profile: Profile = {
    id: userId,
    locale: input.locale,
    default_daily_km: input.defaultDailyKm,
    consent_version: existing?.consent_version ?? CONSENT_VERSION,
    consent_at: existing?.consent_at ?? input.consentAt ?? now(),
    updated_at: now(),
  };
  await db.transaction("rw", [db.profiles, db.outbox], async () => {
    await db.profiles.put(profile);
    await enqueue("profiles", [profile.id]);
  });
  scheduleSync();
  return profile;
}

export interface NewBikeInput {
  brand: string;
  model: string;
  year: number | null;
  nickname: string;
  regNumber: string | null;
  odometerKm: number;
  lastServiceOn: IsoDate;
  lastServiceKm: number;
  today: IsoDate;
}

/** F2 + F3: bike, onboarding odometer reading, and one maintenance item per catalogue interval. */
export async function createBike(input: NewBikeInput): Promise<{ bike: Bike; isGeneric: boolean }> {
  const userId = await requireUserId();
  const db = getDb();
  const catalogOverride = await db.catalog.toArray();
  const resolved = resolveIntervals(input.brand, input.model, input.year, catalogOverride.length ? catalogOverride : undefined);
  const stamp = now();

  const bike: Bike = {
    id: uuid(),
    user_id: userId,
    catalog_model_id: resolved.catalogModelId,
    brand: input.brand,
    model: input.model,
    year: input.year,
    nickname: input.nickname.trim() || input.model,
    reg_number: input.regNumber?.trim().toUpperCase() || null,
    purchase_date: null,
    updated_at: stamp,
    deleted_at: null,
  };
  const items: MaintenanceItem[] = resolved.intervals.map((i) => ({
    id: uuid(),
    user_id: userId,
    bike_id: bike.id,
    item_code: i.item_code,
    interval_km: i.interval_km,
    interval_months: i.interval_months,
    last_done_km: input.lastServiceKm,
    last_done_on: input.lastServiceOn,
    enabled: true,
    is_custom: false,
    is_generic: resolved.isGeneric,
    updated_at: stamp,
    deleted_at: null,
  }));
  const r = reading(userId, bike.id, input.odometerKm, input.today, "onboarding");

  await db.transaction("rw", [db.bikes, db.maintenance_items, db.odometer_readings, db.outbox], async () => {
    await db.bikes.add(bike);
    await db.maintenance_items.bulkAdd(items);
    await db.odometer_readings.add(r);
    await enqueue("bikes", [bike.id]);
    await enqueue("maintenance_items", items.map((i) => i.id));
    await enqueue("odometer_readings", [r.id]);
  });
  scheduleSync();
  return { bike, isGeneric: resolved.isGeneric };
}

export async function deleteBike(bikeId: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", [db.bikes, db.outbox], async () => {
    await db.bikes.update(bikeId, { deleted_at: now(), updated_at: now() });
    await enqueue("bikes", [bikeId]);
  });
  scheduleSync();
}

export async function addOdometerReading(bikeId: string, km: number, recordedOn: IsoDate, isMeterReset = false): Promise<void> {
  const userId = await requireUserId();
  const db = getDb();
  const r = reading(userId, bikeId, km, recordedOn, "manual", isMeterReset);
  await db.transaction("rw", [db.odometer_readings, db.outbox], async () => {
    await db.odometer_readings.add(r);
    await enqueue("odometer_readings", [r.id]);
  });
  scheduleSync();
}

export type ItemPatch = Partial<Pick<MaintenanceItem, "interval_km" | "interval_months" | "last_done_km" | "last_done_on" | "enabled">>;

export async function updateItems(patches: { id: string; patch: ItemPatch }[]): Promise<void> {
  const db = getDb();
  const stamp = now();
  await db.transaction("rw", [db.maintenance_items, db.outbox], async () => {
    for (const { id, patch } of patches) {
      const touchesInterval = "interval_km" in patch || "interval_months" in patch;
      await db.maintenance_items.update(id, { ...patch, ...(touchesInterval ? { is_custom: true } : {}), updated_at: stamp });
    }
    await enqueue("maintenance_items", patches.map((p) => p.id));
  });
  scheduleSync();
}

export interface ServiceLogInput {
  bikeId: string;
  doneOn: IsoDate;
  km: number;
  garageName: string | null;
  items: { code: ItemCode; costPaise: number }[];
  totalCostPaise: number;
  notes: string | null;
  billPhotoPath: string | null;
}

/** F6: saving resets last_done_* on the selected items and writes a `service` odometer reading. */
export async function logService(input: ServiceLogInput): Promise<ServiceLog> {
  const userId = await requireUserId();
  const db = getDb();
  const stamp = now();
  const log: ServiceLog = {
    id: uuid(),
    user_id: userId,
    bike_id: input.bikeId,
    done_on: input.doneOn,
    km: input.km,
    garage_name: input.garageName?.trim() || null,
    total_cost_paise: input.totalCostPaise,
    notes: input.notes?.trim() || null,
    bill_photo_path: input.billPhotoPath,
    updated_at: stamp,
    deleted_at: null,
  };
  const logItems: ServiceLogItem[] = input.items.map((i) => ({
    id: uuid(),
    user_id: userId,
    service_log_id: log.id,
    item_code: i.code,
    cost_paise: i.costPaise,
    updated_at: stamp,
    deleted_at: null,
  }));
  const r = reading(userId, input.bikeId, input.km, input.doneOn, "service");

  await db.transaction("rw", [db.service_logs, db.service_log_items, db.maintenance_items, db.odometer_readings, db.outbox], async () => {
    await db.service_logs.add(log);
    await db.service_log_items.bulkAdd(logItems);
    await db.odometer_readings.add(r);
    const codes = new Set(input.items.map((i) => i.code));
    const items = await db.maintenance_items.where("bike_id").equals(input.bikeId).toArray();
    const touched = items.filter((i) => codes.has(i.item_code) && !i.deleted_at);
    for (const item of touched) {
      // Never move "last done" backwards when back-filling an older bill.
      if (item.last_done_on && item.last_done_on > input.doneOn) continue;
      await db.maintenance_items.update(item.id, { last_done_km: input.km, last_done_on: input.doneOn, updated_at: stamp });
    }
    await enqueue("service_logs", [log.id]);
    await enqueue("service_log_items", logItems.map((i) => i.id));
    await enqueue("odometer_readings", [r.id]);
    await enqueue("maintenance_items", touched.map((i) => i.id));
  });
  scheduleSync();
  return log;
}

export interface FuelLogInput {
  bikeId: string;
  filledOn: IsoDate;
  km: number;
  litres: number;
  amountPaise: number;
  fullTank: boolean;
}

/** F8: also writes a `fuel` odometer reading. */
export async function logFuel(input: FuelLogInput): Promise<FuelLog> {
  const userId = await requireUserId();
  const db = getDb();
  const log: FuelLog = {
    id: uuid(),
    user_id: userId,
    bike_id: input.bikeId,
    filled_on: input.filledOn,
    km: input.km,
    litres: Math.round(input.litres * 100) / 100,
    amount_paise: input.amountPaise,
    full_tank: input.fullTank,
    updated_at: now(),
    deleted_at: null,
  };
  const r = reading(userId, input.bikeId, input.km, input.filledOn, "fuel");
  await db.transaction("rw", [db.fuel_logs, db.odometer_readings, db.outbox], async () => {
    await db.fuel_logs.add(log);
    await db.odometer_readings.add(r);
    await enqueue("fuel_logs", [log.id]);
    await enqueue("odometer_readings", [r.id]);
  });
  scheduleSync();
  return log;
}

export interface DocumentInput {
  bikeId: string;
  docType: DocType;
  expiresOn: IsoDate | null;
  photoPath: string | null;
}

/** F7: one live document per type per bike; saving a new one replaces the previous (soft delete). */
export async function saveDocument(input: DocumentInput): Promise<GarageDocument> {
  const userId = await requireUserId();
  const db = getDb();
  const stamp = now();
  const doc: GarageDocument = {
    id: uuid(),
    user_id: userId,
    bike_id: input.bikeId,
    doc_type: input.docType,
    expires_on: input.expiresOn,
    photo_path: input.photoPath,
    updated_at: stamp,
    deleted_at: null,
  };
  await db.transaction("rw", [db.documents, db.outbox], async () => {
    const previous = await db.documents
      .where("bike_id")
      .equals(input.bikeId)
      .filter((d) => d.doc_type === input.docType && !d.deleted_at)
      .toArray();
    for (const p of previous) await db.documents.update(p.id, { deleted_at: stamp, updated_at: stamp });
    await db.documents.add(doc);
    await enqueue("documents", [...previous.map((p) => p.id), doc.id]);
  });
  scheduleSync();
  return doc;
}

/** Store a compressed photo locally; it uploads on the next sync. Returns the storage path. */
export async function stagePhoto(blob: Blob): Promise<string> {
  const userId = await requireUserId();
  const path = `${userId}/${uuid()}.jpg`;
  await getDb().files.put({ path, blob, createdAt: now(), uploaded: 0 });
  scheduleSync(500);
  return path;
}

export async function countStoredPhotos(): Promise<number> {
  const db = getDb();
  const [logs, docs] = await Promise.all([
    db.service_logs.filter((l) => !!l.bill_photo_path && !l.deleted_at).count(),
    db.documents.filter((d) => !!d.photo_path && !d.deleted_at).count(),
  ]);
  return logs + docs;
}
