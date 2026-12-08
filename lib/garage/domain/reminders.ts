/**
 * Reminder engine (SPEC 1.2). Pure TS, shared by the client dashboard and the daily push job.
 * Status is always computed, never stored.
 */
import type { IsoDate, MaintenanceItem, OdometerReading } from "@/lib/garage/types";
import { addMonths, daysBetween } from "@/lib/garage/domain/dates";

export type ItemStatus = "OK" | "DUE_SOON" | "DUE" | "OVERDUE";

export const STATUS_RANK: Record<ItemStatus, number> = { OVERDUE: 3, DUE: 2, DUE_SOON: 1, OK: 0 };

export const THRESHOLDS = {
  overdueKm: -300,
  overdueDays: -14,
  soonKm: 300,
  soonDays: 14,
  staleDays: 14,
  windowDays: 90,
  minSpanDays: 7,
} as const;

type Reading = Pick<OdometerReading, "km" | "recorded_on" | "is_meter_reset" | "deleted_at">;

function liveReadings(readings: Reading[]): Reading[] {
  return readings
    .filter((r) => !r.deleted_at)
    .sort((a, b) => (a.recorded_on === b.recorded_on ? a.km - b.km : a.recorded_on < b.recorded_on ? -1 : 1));
}

/** Latest reading by date, then km. */
export function latestReading<T extends Reading>(readings: T[]): T | null {
  const live = liveReadings(readings) as T[];
  return live.length ? live[live.length - 1] : null;
}

/**
 * Average km/day from readings in the last 90 days, if ≥2 readings span ≥7 days.
 * Readings before the most recent meter reset are ignored.
 */
export function avgDailyKm(readings: Reading[], defaultDailyKm: number, today: IsoDate): number {
  let live = liveReadings(readings);
  const lastReset = live.map((r) => r.is_meter_reset).lastIndexOf(true);
  if (lastReset >= 0) live = live.slice(lastReset);
  const inWindow = live.filter((r) => {
    const age = daysBetween(r.recorded_on, today);
    return age >= 0 && age <= THRESHOLDS.windowDays;
  });
  if (inWindow.length >= 2) {
    const earliest = inWindow[0];
    const latest = inWindow[inWindow.length - 1];
    const span = daysBetween(earliest.recorded_on, latest.recorded_on);
    if (span >= THRESHOLDS.minSpanDays && latest.km >= earliest.km) {
      return (latest.km - earliest.km) / span;
    }
  }
  return defaultDailyKm;
}

export function projectedKm(latest: Reading | null, dailyKm: number, date: IsoDate): number | null {
  if (!latest) return null;
  const days = Math.max(0, daysBetween(latest.recorded_on, date));
  return Math.round(latest.km + dailyKm * days);
}

export interface ItemEvaluation {
  itemId: string;
  bikeId: string;
  itemCode: MaintenanceItem["item_code"];
  status: ItemStatus;
  dueKm: number | null;
  dueDate: IsoDate | null;
  kmLeft: number | null;
  daysLeft: number | null;
  /** Days until due on the tighter axis (km converted using avg km/day). Used for urgency sort. */
  effectiveDaysLeft: number | null;
  isEstimated: boolean;
  isGeneric: boolean;
}

export function statusFor(kmLeft: number | null, daysLeft: number | null): ItemStatus {
  const km = kmLeft ?? Infinity;
  const days = daysLeft ?? Infinity;
  if (km < THRESHOLDS.overdueKm || days < THRESHOLDS.overdueDays) return "OVERDUE";
  if (km <= 0 || days <= 0) return "DUE";
  if (km <= THRESHOLDS.soonKm || days <= THRESHOLDS.soonDays) return "DUE_SOON";
  return "OK";
}

export interface BikeContext {
  readings: Reading[];
  defaultDailyKm: number;
  today: IsoDate;
}

export function evaluateItem(item: MaintenanceItem, ctx: BikeContext): ItemEvaluation {
  const latest = latestReading(ctx.readings);
  const daily = avgDailyKm(ctx.readings, ctx.defaultDailyKm, ctx.today);
  const projected = projectedKm(latest, daily, ctx.today);

  const dueKm = item.interval_km != null && item.last_done_km != null ? item.last_done_km + item.interval_km : null;
  const dueDate =
    item.interval_months != null && item.last_done_on != null ? addMonths(item.last_done_on, item.interval_months) : null;
  const kmLeft = dueKm != null && projected != null ? dueKm - projected : null;
  const daysLeft = dueDate != null ? daysBetween(ctx.today, dueDate) : null;

  const kmAsDays = kmLeft != null && daily > 0 ? Math.floor(kmLeft / daily) : null;
  const candidates = [daysLeft, kmAsDays].filter((v): v is number => v != null);

  return {
    itemId: item.id,
    bikeId: item.bike_id,
    itemCode: item.item_code,
    status: statusFor(kmLeft, daysLeft),
    dueKm,
    dueDate,
    kmLeft,
    daysLeft,
    effectiveDaysLeft: candidates.length ? Math.min(...candidates) : null,
    isEstimated: latest ? daysBetween(latest.recorded_on, ctx.today) > THRESHOLDS.staleDays : true,
    isGeneric: item.is_generic,
  };
}

export function evaluateBike(items: MaintenanceItem[], ctx: BikeContext): ItemEvaluation[] {
  return items.filter((i) => i.enabled && !i.deleted_at).map((i) => evaluateItem(i, ctx));
}

/** Most urgent first: status rank desc, then fewest effective days left. */
export function sortByUrgency<T extends Pick<ItemEvaluation, "status" | "effectiveDaysLeft">>(evals: T[]): T[] {
  return [...evals].sort((a, b) => {
    const r = STATUS_RANK[b.status] - STATUS_RANK[a.status];
    if (r !== 0) return r;
    return (a.effectiveDaysLeft ?? Infinity) - (b.effectiveDaysLeft ?? Infinity);
  });
}

export function isOdometerStale(readings: Reading[], today: IsoDate): boolean {
  const latest = latestReading(readings);
  return !latest || daysBetween(latest.recorded_on, today) > THRESHOLDS.staleDays;
}

/** Documents remind at exactly these day offsets before expiry (SPEC F7). */
export const DOC_REMINDER_DAYS = [30, 7, 1, 0] as const;

export function documentDaysLeft(expiresOn: IsoDate | null, today: IsoDate): number | null {
  return expiresOn ? daysBetween(today, expiresOn) : null;
}
