import { describe, expect, it } from "vitest";
import { en } from "@/lib/garage/i18n/en";
import { ta } from "@/lib/garage/i18n/ta";
import { formatDate, translate } from "@/lib/garage/i18n";

function keys(o: object, p = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${p}${k}`] : keys(v, `${p}${k}.`)));
}
function placeholders(s: string) {
  return (s.match(/\{\w+\}/g) ?? []).sort();
}

describe("i18n", () => {
  it("ta has every en key with the same placeholders", () => {
    const enKeys = keys(en);
    expect(keys(ta).sort()).toEqual(enKeys.sort());
    for (const k of enKeys) {
      const get = (d: object) => k.split(".").reduce<any>((n, p) => n[p], d);
      expect(placeholders(get(ta)), k).toEqual(placeholders(get(en)));
    }
  });
  it("interpolates", () => {
    expect(translate("en", "dashboard.kmLeft", { n: "1,200" })).toBe("≈ 1,200 km left");
  });
  it("formats DD MMM YYYY", () => {
    expect(formatDate("2026-12-08", "en")).toBe("08 Dec 2026");
  });
});
