import { describe, expect, it } from "vitest";
import type { MaintenanceItem, OdometerReading } from "@/lib/garage/types";
import {
  avgDailyKm,
  evaluateBike,
  evaluateItem,
  isOdometerStale,
  latestReading,
  projectedKm,
  sortByUrgency,
  statusFor,
} from "@/lib/garage/domain/reminders";
import { addMonths, daysBetween } from "@/lib/garage/domain/dates";

const TODAY = "2027-03-01";

function reading(km: number, recorded_on: string, extra: Partial<OdometerReading> = {}): OdometerReading {
  return {
    id: `r-${km}-${recorded_on}`,
    user_id: "u",
    bike_id: "b",
    km,
    recorded_on,
    source: "manual",
    is_meter_reset: false,
    updated_at: "2027-01-01T00:00:00Z",
    deleted_at: null,
    ...extra,
  };
}

function item(extra: Partial<MaintenanceItem> = {}): MaintenanceItem {
  return {
    id: "i1",
    user_id: "u",
    bike_id: "b",
    item_code: "engine_oil",
    interval_km: 6000,
    interval_months: 12,
    last_done_km: 10_000,
    last_done_on: "2026-06-01",
    enabled: true,
    is_custom: false,
    is_generic: false,
    updated_at: "2027-01-01T00:00:00Z",
    deleted_at: null,
    ...extra,
  };
}

describe("dates", () => {
  it("adds months with month-end clamping", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });
  it("counts days across months", () => {
    expect(daysBetween("2027-02-27", "2027-03-01")).toBe(2);
    expect(daysBetween("2027-03-01", "2027-02-27")).toBe(-2);
  });
});

describe("statusFor", () => {
  it.each([
    [500, 100, "OK"],
    [301, 15, "OK"],
    [300, 100, "DUE_SOON"],
    [1000, 14, "DUE_SOON"],
    [0, 100, "DUE"],
    [1000, 0, "DUE"],
    [-300, -14, "DUE"],
    [-301, 100, "OVERDUE"],
    [1000, -15, "OVERDUE"],
    [null, 20, "OK"],
    [null, 10, "DUE_SOON"],
    [100, null, "DUE_SOON"],
    [null, null, "OK"],
  ] as const)("kmLeft=%s daysLeft=%s → %s", (km, days, expected) => {
    expect(statusFor(km, days)).toBe(expected);
  });
});

describe("avgDailyKm", () => {
  it("falls back to default with < 2 readings", () => {
    expect(avgDailyKm([reading(1000, "2027-02-20")], 30, TODAY)).toBe(30);
  });
  it("falls back when readings span < 7 days", () => {
    expect(avgDailyKm([reading(1000, "2027-02-25"), reading(1300, "2027-02-28")], 30, TODAY)).toBe(30);
  });
  it("uses span of readings within 90 days", () => {
    expect(avgDailyKm([reading(1000, "2027-02-01"), reading(1500, "2027-02-11")], 30, TODAY)).toBe(50);
  });
  it("ignores readings older than 90 days", () => {
    const rs = [reading(0, "2026-10-01"), reading(1000, "2027-02-01"), reading(1100, "2027-02-03")];
    expect(avgDailyKm(rs, 30, TODAY)).toBe(30);
  });
  it("ignores soft-deleted readings", () => {
    const rs = [reading(1000, "2027-02-01"), reading(9000, "2027-02-11", { deleted_at: "2027-02-12T00:00:00Z" })];
    expect(avgDailyKm(rs, 30, TODAY)).toBe(30);
  });
  it("ignores readings before a meter reset", () => {
    const rs = [
      reading(50_000, "2027-01-15"),
      reading(100, "2027-02-01", { is_meter_reset: true }),
      reading(400, "2027-02-11"),
    ];
    expect(avgDailyKm(rs, 30, TODAY)).toBe(30);
  });
});

describe("projectedKm", () => {
  it("projects forward from latest reading", () => {
    expect(projectedKm(reading(1000, "2027-02-19"), 30, TODAY)).toBe(1300);
  });
  it("returns null without readings", () => {
    expect(projectedKm(null, 30, TODAY)).toBeNull();
  });
  it("picks latest by date then km", () => {
    expect(latestReading([reading(900, "2027-02-01"), reading(950, "2027-02-01"), reading(800, "2027-01-01")])?.km).toBe(950);
  });
});

describe("evaluateItem", () => {
  const ctx = (rs: OdometerReading[], defaultDailyKm = 30) => ({ readings: rs, defaultDailyKm, today: TODAY });

  it("OK when far from both limits", () => {
    const e = evaluateItem(item(), ctx([reading(11_000, "2027-02-25")]));
    // projected = 11000 + 30*4 = 11120 → kmLeft 4880; due 2027-06-01 → 92 days
    expect(e.kmLeft).toBe(4880);
    expect(e.daysLeft).toBe(92);
    expect(e.status).toBe("OK");
    expect(e.isEstimated).toBe(false);
  });

  it("DUE_SOON by km", () => {
    const e = evaluateItem(item(), ctx([reading(15_800, "2027-03-01")]));
    expect(e.kmLeft).toBe(200);
    expect(e.status).toBe("DUE_SOON");
  });

  it("DUE by date", () => {
    const e = evaluateItem(item({ last_done_on: "2026-03-01" }), ctx([reading(10_500, "2027-03-01")]));
    expect(e.daysLeft).toBe(0);
    expect(e.status).toBe("DUE");
  });

  it("OVERDUE by km", () => {
    const e = evaluateItem(item(), ctx([reading(16_400, "2027-03-01")]));
    expect(e.status).toBe("OVERDUE");
  });

  it("null interval_km uses date only", () => {
    const e = evaluateItem(item({ interval_km: null, last_done_on: "2026-03-10" }), ctx([reading(99_999, "2027-03-01")]));
    expect(e.kmLeft).toBeNull();
    expect(e.daysLeft).toBe(9);
    expect(e.status).toBe("DUE_SOON");
  });

  it("null interval_months uses km only", () => {
    const e = evaluateItem(item({ interval_months: null, last_done_on: "2010-01-01" }), ctx([reading(10_100, "2027-03-01")]));
    expect(e.dueDate).toBeNull();
    expect(e.status).toBe("OK");
  });

  it("stale odometer marks estimated and projects with average", () => {
    const e = evaluateItem(item(), ctx([reading(14_000, "2027-01-30")]));
    // 30 days stale × 30 km/day = 900 → projected 14900 → kmLeft 1100
    expect(e.isEstimated).toBe(true);
    expect(e.kmLeft).toBe(1100);
  });

  it("no readings → km unknown, estimated", () => {
    const e = evaluateItem(item(), ctx([]));
    expect(e.kmLeft).toBeNull();
    expect(e.isEstimated).toBe(true);
  });

  it("evaluateBike skips disabled and deleted items", () => {
    const items = [item(), item({ id: "i2", enabled: false }), item({ id: "i3", deleted_at: "2027-01-01T00:00:00Z" })];
    expect(evaluateBike(items, ctx([reading(11_000, "2027-03-01")]))).toHaveLength(1);
  });

  it("service reset returns the item to OK", () => {
    const before = evaluateItem(item(), ctx([reading(16_400, "2027-03-01")]));
    const after = evaluateItem(item({ last_done_km: 16_400, last_done_on: "2027-03-01" }), ctx([reading(16_400, "2027-03-01")]));
    expect(before.status).toBe("OVERDUE");
    expect(after.status).toBe("OK");
  });
});

describe("sortByUrgency", () => {
  it("orders by status then effective days", () => {
    const sorted = sortByUrgency([
      { id: "a", status: "OK" as const, effectiveDaysLeft: 5 },
      { id: "b", status: "DUE_SOON" as const, effectiveDaysLeft: 10 },
      { id: "c", status: "DUE_SOON" as const, effectiveDaysLeft: 2 },
      { id: "d", status: "OVERDUE" as const, effectiveDaysLeft: -40 },
    ]);
    expect(sorted.map((s) => s.id)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("isOdometerStale", () => {
  it("is stale after 14 days", () => {
    expect(isOdometerStale([reading(1, "2027-02-14")], TODAY)).toBe(true);
    expect(isOdometerStale([reading(1, "2027-02-15")], TODAY)).toBe(false);
    expect(isOdometerStale([], TODAY)).toBe(true);
  });
});
