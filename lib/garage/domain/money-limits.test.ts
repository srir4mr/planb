import { describe, expect, it } from "vitest";
import { formatInr, rupeesToPaise } from "@/lib/garage/domain/money";
import { YEARLY_SAVING_PAISE, canAddBike, canAddPhoto, effectiveTier, shouldShowSoftPrompt } from "@/lib/garage/domain/limits";

describe("money", () => {
  it("parses rupees to paise", () => {
    expect(rupeesToPaise("1,250.5")).toBe(125_050);
    expect(rupeesToPaise("₹999")).toBe(99_900);
    expect(rupeesToPaise("12.345")).toBeNull();
    expect(rupeesToPaise("abc")).toBeNull();
    expect(rupeesToPaise("")).toBeNull();
  });
  it("formats en-IN", () => {
    expect(formatInr(12_345_600)).toBe("₹1,23,456");
    expect(formatInr(9_950)).toBe("₹99.50");
  });
});

describe("limits", () => {
  const now = new Date("2027-03-01T00:00:00Z");
  it("effectiveTier respects expiry", () => {
    expect(effectiveTier({ tier: "pro", expires_at: null }, now)).toBe("pro");
    expect(effectiveTier({ tier: "pro", expires_at: "2027-07-01T00:00:00Z" }, now)).toBe("pro");
    expect(effectiveTier({ tier: "pro", expires_at: "2027-02-01T00:00:00Z" }, now)).toBe("free");
    expect(effectiveTier({ tier: "free", expires_at: null }, now)).toBe("free");
  });
  it("gates bikes and photos only when paywall is on and tier is free", () => {
    expect(canAddBike("free", 2, false)).toBe(true);
    expect(canAddBike("free", 1, true)).toBe(true);
    expect(canAddBike("free", 2, true)).toBe(false);
    expect(canAddBike("pro", 20, true)).toBe(true);
    expect(canAddPhoto("free", 10, true)).toBe(false);
    expect(canAddPhoto("free", 9, true)).toBe(true);
    expect(canAddPhoto("fleet", 99, true)).toBe(true);
  });
  it("yearly saving is ₹189", () => {
    expect(YEARLY_SAVING_PAISE).toBe(18_900);
  });
  it("soft prompt after 3rd log, 30-day cooldown", () => {
    const base = { paywallEnabled: true, tier: "free" as const, serviceLogCount: 3, lastDismissedAt: null, now };
    expect(shouldShowSoftPrompt(base)).toBe(true);
    expect(shouldShowSoftPrompt({ ...base, serviceLogCount: 2 })).toBe(false);
    expect(shouldShowSoftPrompt({ ...base, paywallEnabled: false })).toBe(false);
    expect(shouldShowSoftPrompt({ ...base, lastDismissedAt: "2027-02-15T00:00:00Z" })).toBe(false);
    expect(shouldShowSoftPrompt({ ...base, lastDismissedAt: "2027-01-01T00:00:00Z" })).toBe(true);
  });
});
