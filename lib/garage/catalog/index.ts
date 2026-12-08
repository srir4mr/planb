import raw from "@/lib/garage/catalog/models.json";
import { catalogIdFor, type CatalogInterval, type CatalogModel } from "@/lib/garage/catalog/schema";
import { GENERIC_DEFAULTS } from "@/lib/garage/catalog/generic-defaults";

/** Catalogue bundled at build time (validated by `npm run catalog:check`). */
export const BUNDLED_CATALOG = raw as { catalog_version: number; models: CatalogModel[] };

export interface ResolvedIntervals {
  catalogModelId: string | null;
  intervals: CatalogInterval[];
  isGeneric: boolean;
}

/**
 * Pick intervals for a bike: exact catalogue model (and year in range), else GENERIC_DEFAULTS.
 * `models` lets the client pass a newer catalogue fetched from Supabase.
 */
export function resolveIntervals(
  brand: string,
  model: string,
  year: number | null,
  models: CatalogModel[] = BUNDLED_CATALOG.models
): ResolvedIntervals {
  const id = catalogIdFor(brand, model);
  const match = models.find(
    (m) =>
      m.id === id &&
      (year == null || ((m.year_from == null || year >= m.year_from) && (m.year_to == null || year <= m.year_to)))
  );
  if (match) return { catalogModelId: match.id, intervals: match.intervals, isGeneric: false };
  return { catalogModelId: null, intervals: GENERIC_DEFAULTS, isGeneric: true };
}
