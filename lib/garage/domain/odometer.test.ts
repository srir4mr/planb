import { describe, expect, it } from "vitest";
import { checkOdometer } from "@/lib/garage/domain/odometer";

const r = (km: number, recorded_on: string) => ({ km, recorded_on, is_meter_reset: false, deleted_at: null });

describe("checkOdometer", () => {
  it("accepts first reading", () => {
    expect(checkOdometer([], 5000, "2027-01-01")).toEqual({ ok: true });
  });
  it("rejects lower reading unless meter replaced", () => {
    expect(checkOdometer([r(5000, "2027-01-01")], 4000, "2027-01-02")).toMatchObject({ ok: false, reason: "LOWER_THAN_LAST" });
    expect(checkOdometer([r(5000, "2027-01-01")], 4000, "2027-01-02", { meterReplaced: true })).toEqual({ ok: true });
  });
  it("rejects > 500 km/day unless confirmed", () => {
    expect(checkOdometer([r(5000, "2027-01-01")], 6100, "2027-01-03")).toMatchObject({ ok: false, reason: "IMPLAUSIBLE_JUMP", kmPerDay: 550 });
    expect(checkOdometer([r(5000, "2027-01-01")], 6000, "2027-01-03")).toEqual({ ok: true });
    expect(checkOdometer([r(5000, "2027-01-01")], 6100, "2027-01-03", { jumpConfirmed: true })).toEqual({ ok: true });
  });
  it("treats same-day readings as 1 day", () => {
    expect(checkOdometer([r(5000, "2027-01-01")], 5600, "2027-01-01")).toMatchObject({ reason: "IMPLAUSIBLE_JUMP" });
  });
});
