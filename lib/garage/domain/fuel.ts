import type { FuelLog } from "@/lib/garage/types";

export interface FuelEfficiency {
  fuelLogId: string;
  kmPerLitre: number;
}

/**
 * km/l between consecutive full-tank fills (SPEC F8). Litres of any partial fills in between are
 * added to the closing full fill, which is the standard fill-to-fill method.
 */
export function fuelEfficiency(logs: Pick<FuelLog, "id" | "km" | "litres" | "full_tank" | "filled_on" | "deleted_at">[]): FuelEfficiency[] {
  const sorted = logs
    .filter((l) => !l.deleted_at)
    .sort((a, b) => (a.km !== b.km ? a.km - b.km : a.filled_on < b.filled_on ? -1 : 1));
  const out: FuelEfficiency[] = [];
  let anchorKm: number | null = null;
  let litresSinceAnchor = 0;
  for (const log of sorted) {
    if (anchorKm == null) {
      if (log.full_tank) anchorKm = log.km;
      continue;
    }
    litresSinceAnchor += Number(log.litres);
    if (log.full_tank) {
      const distance = log.km - anchorKm;
      if (distance > 0 && litresSinceAnchor > 0) {
        out.push({ fuelLogId: log.id, kmPerLitre: Math.round((distance / litresSinceAnchor) * 10) / 10 });
      }
      anchorKm = log.km;
      litresSinceAnchor = 0;
    }
  }
  return out;
}

export function averageKmPerLitre(eff: FuelEfficiency[]): number | null {
  if (!eff.length) return null;
  return Math.round((eff.reduce((s, e) => s + e.kmPerLitre, 0) / eff.length) * 10) / 10;
}
