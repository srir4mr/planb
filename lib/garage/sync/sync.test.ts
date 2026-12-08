import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GarageDB, getDb, setDb, setMeta, META } from "@/lib/garage/db/dexie";
import { configureSync, bindUser, syncNow } from "@/lib/garage/sync/engine";
import { applyChanges } from "@/lib/garage/sync/pull";
import { emptyChangeSet, type ChangeSet, type PullResponse, type PushRequest, type SyncTransport } from "@/lib/garage/sync/transport";
import { createBike, logService, stagePhoto, addOdometerReading } from "@/lib/garage/data/actions";
import { evaluateBike } from "@/lib/garage/domain/reminders";
import { SYNC_TABLES } from "@/lib/garage/types";

const USER = "11111111-1111-4111-8111-111111111111";

/** In-memory server with the same LWW + pagination semantics as sync_push/sync_pull. */
function fakeServer(opts: { quota?: boolean } = {}) {
  const store = new Map<string, Record<string, any>>();
  let clock = 0;
  const pushes: PushRequest[] = [];
  const uploads: string[] = [];
  const transport: SyncTransport = {
    async push(req) {
      pushes.push(req);
      let applied = 0;
      let skipped = 0;
      for (const table of SYNC_TABLES) {
        for (const row of (req.changes[table] ?? []) as any[]) {
          const key = `${table}:${row.id}`;
          const prev = store.get(key);
          if (prev && Date.parse(prev.updated_at) >= Date.parse(row.updated_at)) {
            skipped++;
            continue;
          }
          store.set(key, { ...row, __table: table, server_updated_at: ++clock });
          applied++;
        }
      }
      return { batch_id: req.batch_id, applied, skipped_stale: skipped, rejected: [], server_time: String(clock) };
    },
    async pull(since): Promise<PullResponse> {
      const changes = emptyChangeSet();
      for (const row of store.values()) {
        if (since == null || row.server_updated_at >= Number(since)) {
          const { __table, ...rest } = row;
          (changes[__table as keyof ChangeSet] as any[]).push(rest);
        }
      }
      return { server_time: String(clock + 1), changes, entitlement: { tier: "free", expires_at: null }, paywall_enabled: false, catalog_version: 1, has_more: false };
    },
    async uploadFile(path) {
      if (opts.quota) return "quota";
      uploads.push(path);
      return "ok";
    },
    async fetchCatalog() {
      return [];
    },
  };
  return { transport, store, pushes, uploads };
}

beforeEach(async () => {
  setDb(new GarageDB(`test-${Math.random()}`));
  await setMeta(META.userId, USER);
  await setMeta(META.catalogVersion, 1);
});
afterEach(async () => {
  await getDb().delete();
  configureSync(null);
});

describe("critical path: add bike → log service → status OK", () => {
  it("resets the serviced items and keeps everything consistent", async () => {
    const { bike, isGeneric } = await createBike({
      brand: "Ducati", model: "Panigale V4", year: 2022, nickname: "", regNumber: "tn 37 ab 1234",
      odometerKm: 20_000, lastServiceOn: "2026-01-01", lastServiceKm: 8_000, today: "2027-03-01",
    });
    expect(isGeneric).toBe(false);
    expect(bike.nickname).toBe("Panigale V4");
    expect(bike.reg_number).toBe("TN 37 AB 1234");

    const db = getDb();
    const ctx = async () => ({ readings: await db.odometer_readings.where("bike_id").equals(bike.id).toArray(), defaultDailyKm: 30, today: "2027-03-01" });
    let items = await db.maintenance_items.where("bike_id").equals(bike.id).toArray();
    expect(items).toHaveLength(14);
    let evals = evaluateBike(items, await ctx());
    expect(evals.find((e) => e.itemCode === "engine_oil")!.status).toBe("OVERDUE");

    await logService({
      bikeId: bike.id, doneOn: "2027-03-01", km: 20_050, garageName: "Plan B Works",
      items: [{ code: "engine_oil", costPaise: 450_000 }, { code: "oil_filter", costPaise: 90_000 }],
      totalCostPaise: 540_000, notes: null, billPhotoPath: null,
    });
    items = await db.maintenance_items.where("bike_id").equals(bike.id).toArray();
    evals = evaluateBike(items, await ctx());
    expect(evals.find((e) => e.itemCode === "engine_oil")!.status).toBe("OK");
    expect(evals.find((e) => e.itemCode === "oil_filter")!.status).toBe("OK");
    expect((await db.odometer_readings.where("bike_id").equals(bike.id).toArray()).map((r) => r.source).sort()).toEqual(["onboarding", "service"]);
  });

  it("uses generic defaults for models outside the catalogue", async () => {
    const { isGeneric } = await createBike({
      brand: "KTM", model: "390 Duke", year: 2024, nickname: "Duke", regNumber: null,
      odometerKm: 1000, lastServiceOn: "2027-01-01", lastServiceKm: 1000, today: "2027-01-01",
    });
    expect(isGeneric).toBe(true);
    const items = await getDb().maintenance_items.toArray();
    expect(items.every((i) => i.is_generic)).toBe(true);
  });
});

describe("sync", () => {
  it("pushes outbox in FK order, empties it, and round-trips through pull", async () => {
    const server = fakeServer();
    configureSync(server.transport);
    await bindUser(USER);
    await createBike({ brand: "KTM", model: "390 Duke", year: 2024, nickname: "D", regNumber: null, odometerKm: 1, lastServiceOn: "2027-01-01", lastServiceKm: 1, today: "2027-01-01" });
    expect(await getDb().outbox.count()).toBe(16);

    await syncNow();
    expect(await getDb().outbox.count()).toBe(0);
    expect(server.pushes).toHaveLength(1);
    const keys = Object.entries(server.pushes[0].changes).filter(([, v]) => (v as unknown[]).length).map(([k]) => k);
    expect(keys.indexOf("bikes")).toBeLessThan(keys.indexOf("maintenance_items"));
    expect(server.store.size).toBe(16);

    // A second device's newer edit arrives via pull and wins.
    const bikeRow = [...server.store.values()].find((r) => r.__table === "bikes")!;
    server.store.set(`bikes:${bikeRow.id}`, { ...bikeRow, nickname: "Renamed", updated_at: "2099-01-01T00:00:00Z", server_updated_at: 999 });
    await syncNow();
    expect((await getDb().bikes.get(bikeRow.id))!.nickname).toBe("Renamed");
  });

  it("does not let an older server row overwrite a newer local edit", async () => {
    await createBike({ brand: "KTM", model: "390 Duke", year: 2024, nickname: "Local", regNumber: null, odometerKm: 1, lastServiceOn: "2027-01-01", lastServiceKm: 1, today: "2027-01-01" });
    const bike = (await getDb().bikes.toArray())[0];
    const changes = emptyChangeSet();
    changes.bikes.push({ ...bike, nickname: "Stale", updated_at: "2000-01-01T00:00:00+00:00" });
    await applyChanges(changes);
    expect((await getDb().bikes.get(bike.id))!.nickname).toBe("Local");
  });

  it("caps a push at 500 rows and drains the rest in later batches", async () => {
    const server = fakeServer();
    configureSync(server.transport);
    await createBike({ brand: "KTM", model: "390 Duke", year: 2024, nickname: "D", regNumber: null, odometerKm: 1, lastServiceOn: "2027-01-01", lastServiceKm: 1, today: "2027-01-01" });
    const bike = (await getDb().bikes.toArray())[0];
    for (let i = 0; i < 600; i++) await addOdometerReading(bike.id, 2 + i, "2027-01-02");
    await syncNow();
    expect(server.pushes.length).toBeGreaterThanOrEqual(2);
    for (const p of server.pushes) {
      const n = Object.values(p.changes).reduce((s, v) => s + (v as unknown[]).length, 0);
      expect(n).toBeLessThanOrEqual(500);
    }
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("uploads staged photos, and detaches them when over quota", async () => {
    const ok = fakeServer();
    configureSync(ok.transport);
    const path = await stagePhoto(new Blob(["x"], { type: "image/jpeg" }));
    expect(path.startsWith(`${USER}/`)).toBe(true);
    await syncNow();
    expect(ok.uploads).toEqual([path]);

    const full = fakeServer({ quota: true });
    configureSync(full.transport);
    await createBike({ brand: "KTM", model: "390 Duke", year: 2024, nickname: "D", regNumber: null, odometerKm: 1, lastServiceOn: "2027-01-01", lastServiceKm: 1, today: "2027-01-01" });
    const bike = (await getDb().bikes.toArray())[0];
    const p2 = await stagePhoto(new Blob(["y"], { type: "image/jpeg" }));
    const log = await logService({ bikeId: bike.id, doneOn: "2027-01-05", km: 100, garageName: null, items: [], totalCostPaise: 0, notes: null, billPhotoPath: p2 });
    await syncNow();
    expect((await getDb().service_logs.get(log.id))!.bill_photo_path).toBeNull();
    expect(await getDb().service_logs.count()).toBe(1);
  });

  it("wipes local data when a different user signs in", async () => {
    await bindUser(USER);
    await createBike({ brand: "KTM", model: "390 Duke", year: 2024, nickname: "D", regNumber: null, odometerKm: 1, lastServiceOn: "2027-01-01", lastServiceKm: 1, today: "2027-01-01" });
    await bindUser("22222222-2222-4222-8222-222222222222");
    expect(await getDb().bikes.count()).toBe(0);
  });
});
