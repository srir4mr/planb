import { describe, expect, it } from "vitest";
import { averageKmPerLitre, fuelEfficiency } from "@/lib/garage/domain/fuel";

const f = (id: string, km: number, litres: number, full_tank = true) => ({ id, km, litres, full_tank, filled_on: "2027-01-01", deleted_at: null });

describe("fuelEfficiency", () => {
  it("computes km/l between full fills", () => {
    expect(fuelEfficiency([f("a", 1000, 10), f("b", 1300, 15)])).toEqual([{ fuelLogId: "b", kmPerLitre: 20 }]);
  });
  it("adds partial fill litres to the next full fill", () => {
    expect(fuelEfficiency([f("a", 1000, 10), f("b", 1150, 5, false), f("c", 1300, 10)])).toEqual([{ fuelLogId: "c", kmPerLitre: 20 }]);
  });
  it("skips partial fills before the first full fill", () => {
    expect(fuelEfficiency([f("a", 900, 3, false), f("b", 1000, 10)])).toEqual([]);
  });
  it("averages", () => {
    expect(averageKmPerLitre([{ fuelLogId: "x", kmPerLitre: 20 }, { fuelLogId: "y", kmPerLitre: 18 }])).toBe(19);
    expect(averageKmPerLitre([])).toBeNull();
  });
});
