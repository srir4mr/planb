import type { ItemCode } from "@/lib/garage/types";

/** Marketplace category for each maintenance item (SPEC 1.4). Unmapped items search by label instead. */
export const ITEM_CATEGORY: Partial<Record<ItemCode, string>> = {
  brake_pads_front: "brake-pads",
  brake_pads_rear: "brake-pads",
  tyre_front: "tyres",
  tyre_rear: "tyres",
  battery: "electronics",
};

/** English search labels (marketplace search is English-only). */
export const ITEM_SEARCH_LABEL: Record<ItemCode, string> = {
  periodic_service: "service kit",
  engine_oil: "engine oil",
  oil_filter: "oil filter",
  air_filter: "air filter",
  spark_plug: "spark plug",
  chain_lube: "chain lube",
  chain_kit: "chain kit",
  brake_pads_front: "brake pads",
  brake_pads_rear: "brake pads",
  brake_fluid: "brake fluid",
  tyre_front: "front tyre",
  tyre_rear: "rear tyre",
  coolant: "coolant",
  battery: "battery",
};

/** F13 revenue path: deep link into marketplace search pre-filtered for this bike and part. */
export function shopPartsHref(brand: string, model: string, code: ItemCode): string {
  const params = new URLSearchParams({ brand, model });
  const category = ITEM_CATEGORY[code];
  if (category) params.set("category", category);
  else params.set("q", ITEM_SEARCH_LABEL[code]);
  params.set("utm_source", "garage");
  params.set("utm_medium", "reminder");
  params.set("utm_campaign", code);
  return `/marketplace/search?${params.toString()}`;
}
