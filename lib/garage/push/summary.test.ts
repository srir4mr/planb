import { describe, expect, it } from "vitest";
import { decidePush, digestOf, istDate, type UserSnapshot } from "@/lib/garage/push/summary";
import type { Bike, MaintenanceItem } from "@/lib/garage/types";

const NOW = new Date("2027-03-01T03:30:00Z"); // 09:00 IST
const bike: Bike = { id: "b1", user_id: "u", catalog_model_id: null, brand: "Ducati", model: "Panigale V4", year: 2022, nickname: "Rosso", reg_number: null, purchase_date: null, updated_at: "", deleted_at: null };
const item = (id: string, last_done_km: number): MaintenanceItem => ({ id, user_id: "u", bike_id: "b1", item_code: id as MaintenanceItem["item_code"], interval_km: 6000, interval_months: null, last_done_km, last_done_on: "2027-01-01", enabled: true, is_custom: false, is_generic: false, updated_at: "", deleted_at: null });

function snapshot(over: Partial<UserSnapshot> = {}): UserSnapshot {
  return {
    locale: "en",
    defaultDailyKm: 30,
    bikes: [bike],
    items: [item("engine_oil", 4000), item("chain_kit", 9000)],
    readings: [{ id: "r", user_id: "u", bike_id: "b1", km: 10_000, recorded_on: "2027-02-28", source: "manual", is_meter_reset: false, updated_at: "", deleted_at: null }],
    documents: [],
    ...over,
  };
}
const fresh = { lastPushAt: null, lastDigest: null, lastStaleNudgeAt: null };

describe("decidePush", () => {
  it("sends when an item newly enters a due state", () => {
    const d = decidePush(snapshot(), fresh, NOW);
    expect(d.send).toBe(true);
    expect(d.payload!.body).toContain("Rosso: Engine oil");
    expect(d.payload!.url).toBe("/garage");
  });

  it("does not repeat the same digest", () => {
    const first = decidePush(snapshot(), fresh, NOW);
    const second = decidePush(snapshot(), { lastPushAt: "2027-02-28T03:30:00Z", lastDigest: first.digest, lastStaleNudgeAt: null }, NOW);
    expect(second.send).toBe(false);
  });

  it("sends at most once per IST day", () => {
    const d = decidePush(snapshot(), { lastPushAt: "2027-03-01T00:00:00Z", lastDigest: null, lastStaleNudgeAt: null }, NOW);
    expect(d.send).toBe(false);
  });

  it("sends for documents at 30/7/1/0 days only", () => {
    const docs = (expires_on: string) => [{ id: "d", user_id: "u", bike_id: "b1", doc_type: "insurance" as const, expires_on, photo_path: null, updated_at: "", deleted_at: null }];
    const quiet = { lastPushAt: null, lastDigest: digestOf([{ itemId: "engine_oil", status: "OVERDUE" }]), lastStaleNudgeAt: null };
    const base = snapshot({ items: [] });
    expect(decidePush({ ...base, documents: docs("2027-03-08") }, quiet, NOW).payload?.body).toContain("Insurance for Rosso expires in 7 days");
    expect(decidePush({ ...base, documents: docs("2027-03-09") }, quiet, NOW).send).toBe(false);
    expect(decidePush({ ...base, documents: docs("2027-03-01") }, quiet, NOW).payload?.body).toContain("expires today");
  });

  it("nudges a stale odometer at most once a week", () => {
    const stale = snapshot({ items: [], readings: [{ id: "r", user_id: "u", bike_id: "b1", km: 1, recorded_on: "2027-01-01", source: "manual", is_meter_reset: false, updated_at: "", deleted_at: null }] });
    const d = decidePush(stale, fresh, NOW);
    expect(d.send).toBe(true);
    expect(d.staleNudge).toBe(true);
    expect(decidePush(stale, { ...fresh, lastStaleNudgeAt: "2027-02-27T03:30:00Z" }, NOW).send).toBe(false);
  });

  it("localizes to Tamil", () => {
    const d = decidePush(snapshot({ locale: "ta" }), fresh, NOW);
    expect(d.payload!.title).toBe("சர்வீஸ் நினைவூட்டல்");
  });

  it("uses the IST calendar date", () => {
    expect(istDate(new Date("2027-02-28T19:00:00Z"))).toBe("2027-03-01");
  });
});
