import { describe, expect, it } from "vitest";
import models from "@/lib/garage/catalog/models.json";
import { catalogIdFor, catalogSchema } from "@/lib/garage/catalog/schema";
import { resolveIntervals } from "@/lib/garage/catalog";
import { GENERIC_DEFAULTS } from "@/lib/garage/catalog/generic-defaults";
import { shopPartsHref } from "@/lib/garage/catalog/category-map";
import { ITEM_CODES } from "@/lib/garage/types";
import { buildSeed } from "@/scripts/build-catalog-seed";

describe("catalogue", () => {
  it("bundled models.json is valid", () => {
    expect(catalogSchema.safeParse(models).success).toBe(true);
  });
  it("rejects models not on the site's bike list", () => {
    const bad = { catalog_version: 1, models: [{ ...models.models[0], id: "ducati-foo", model: "Foo" }] };
    expect(catalogSchema.safeParse(bad).success).toBe(false);
  });
  it("rejects intervals with neither km nor months", () => {
    const m = { ...models.models[0], intervals: [{ item_code: "battery", interval_km: null, interval_months: null }] };
    expect(catalogSchema.safeParse({ catalog_version: 1, models: [m] }).success).toBe(false);
  });
  it("slugs ids like the spec", () => {
    expect(catalogIdFor("BMW Motorrad", "R 1250 GS")).toBe("bmw-motorrad-r-1250-gs");
    expect(catalogIdFor("Kawasaki", "Ninja ZX-10R")).toBe("kawasaki-ninja-zx-10r");
  });
  it("generic defaults cover every item code exactly once", () => {
    expect(GENERIC_DEFAULTS.map((g) => g.item_code).sort()).toEqual([...ITEM_CODES].sort());
  });
  it("resolves catalogue model or falls back to generic", () => {
    expect(resolveIntervals("Ducati", "Panigale V4", 2022)).toMatchObject({ catalogModelId: "ducati-panigale-v4", isGeneric: false });
    expect(resolveIntervals("Ducati", "Panigale V4", 2010)).toMatchObject({ catalogModelId: null, isGeneric: true });
    expect(resolveIntervals("KTM", "390 Duke", 2024).isGeneric).toBe(true);
  });
  it("builds shop-parts links per mapping", () => {
    expect(shopPartsHref("Ducati", "Panigale V4", "brake_pads_front")).toContain("category=brake-pads");
    expect(shopPartsHref("Ducati", "Panigale V4", "engine_oil")).toContain("q=engine+oil");
    expect(shopPartsHref("Ducati", "Panigale V4", "battery")).toContain("category=electronics");
  });
  it("seed SQL escapes and upserts", () => {
    const sql = buildSeed({ catalog_version: 1, models: [{ ...models.models[0], source_ref: "Owner's manual p.12" }] });
    expect(sql).toContain("'Owner''s manual p.12'");
    expect(sql).toContain("on conflict (id) do update");
    expect(sql.match(/insert into catalog_intervals/g)).toHaveLength(14);
  });
});
