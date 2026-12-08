import { z } from "zod";
import { ITEM_CODES } from "@/lib/garage/types";
import { BIKE_MODELS_BY_BRAND } from "@/lib/marketplace/data/bikes";
import type { BikeBrand } from "@/lib/marketplace/types";

export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function catalogIdFor(brand: string, model: string): string {
  return slug(`${brand}-${model}`);
}

export const intervalSchema = z
  .object({
    item_code: z.enum(ITEM_CODES),
    interval_km: z.number().int().positive().nullable(),
    interval_months: z.number().int().positive().nullable(),
  })
  .refine((i) => i.interval_km != null || i.interval_months != null, {
    message: "interval_km or interval_months is required",
  });

export const catalogModelSchema = z
  .object({
    id: z.string().min(1),
    brand: z.string().min(1),
    model: z.string().min(1),
    year_from: z.number().int().min(1950).nullable(),
    year_to: z.number().int().min(1950).nullable(),
    fuel: z.enum(["petrol", "electric"]).default("petrol"),
    source_ref: z.string().min(3),
    intervals: z.array(intervalSchema).min(1),
  })
  .superRefine((m, ctx) => {
    const models = (BIKE_MODELS_BY_BRAND as Record<string, string[]>)[m.brand as BikeBrand];
    if (!models) ctx.addIssue({ code: "custom", message: `Unknown brand "${m.brand}" (not in BIKE_MODELS_BY_BRAND)` });
    else if (!models.includes(m.model))
      ctx.addIssue({ code: "custom", message: `Unknown model "${m.model}" for ${m.brand} (not in BIKE_MODELS_BY_BRAND)` });
    if (m.id !== catalogIdFor(m.brand, m.model))
      ctx.addIssue({ code: "custom", message: `id must be "${catalogIdFor(m.brand, m.model)}"` });
    if (m.year_from != null && m.year_to != null && m.year_to < m.year_from)
      ctx.addIssue({ code: "custom", message: "year_to is before year_from" });
    const codes = m.intervals.map((i) => i.item_code);
    const dupes = codes.filter((c, i) => codes.indexOf(c) !== i);
    if (dupes.length) ctx.addIssue({ code: "custom", message: `Duplicate item codes: ${dupes.join(", ")}` });
  });

export const catalogSchema = z
  .object({
    catalog_version: z.number().int().positive(),
    models: z.array(catalogModelSchema),
  })
  .superRefine((c, ctx) => {
    const ids = c.models.map((m) => m.id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dupes.length) ctx.addIssue({ code: "custom", message: `Duplicate model ids: ${dupes.join(", ")}` });
  });

export type CatalogInterval = z.infer<typeof intervalSchema>;
export type CatalogModel = z.infer<typeof catalogModelSchema>;
export type Catalog = z.infer<typeof catalogSchema>;
