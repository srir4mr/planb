import type { CatalogInterval } from "@/lib/garage/catalog/schema";

/** Used when a bike's model is not in the catalogue. Shown as "generic — check your manual". */
export const GENERIC_DEFAULTS: CatalogInterval[] = [
  { item_code: "periodic_service", interval_km: 6000, interval_months: 12 },
  { item_code: "engine_oil", interval_km: 6000, interval_months: 12 },
  { item_code: "oil_filter", interval_km: 6000, interval_months: 12 },
  { item_code: "air_filter", interval_km: 12000, interval_months: 24 },
  { item_code: "spark_plug", interval_km: 12000, interval_months: 24 },
  { item_code: "chain_lube", interval_km: 500, interval_months: null },
  { item_code: "chain_kit", interval_km: 20000, interval_months: null },
  { item_code: "brake_pads_front", interval_km: 15000, interval_months: null },
  { item_code: "brake_pads_rear", interval_km: 15000, interval_months: null },
  { item_code: "brake_fluid", interval_km: null, interval_months: 24 },
  { item_code: "tyre_front", interval_km: 15000, interval_months: 60 },
  { item_code: "tyre_rear", interval_km: 12000, interval_months: 60 },
  { item_code: "coolant", interval_km: null, interval_months: 24 },
  { item_code: "battery", interval_km: null, interval_months: 36 },
];
