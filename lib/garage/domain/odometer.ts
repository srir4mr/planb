import type { IsoDate, OdometerReading } from "@/lib/garage/types";
import { daysBetween } from "@/lib/garage/domain/dates";
import { latestReading } from "@/lib/garage/domain/reminders";

export const MAX_KM_PER_DAY = 500;

export type OdometerCheck =
  | { ok: true }
  | { ok: false; reason: "LOWER_THAN_LAST"; lastKm: number }
  | { ok: false; reason: "IMPLAUSIBLE_JUMP"; lastKm: number; kmPerDay: number };

export interface OdometerConfirmations {
  /** User confirmed the meter was replaced (reading may go down). */
  meterReplaced?: boolean;
  /** User confirmed a > 500 km/day jump is real. */
  jumpConfirmed?: boolean;
}

/** SPEC F4: reject readings below the last one, or implying > 500 km/day, unless confirmed. */
export function checkOdometer(
  readings: Pick<OdometerReading, "km" | "recorded_on" | "is_meter_reset" | "deleted_at">[],
  km: number,
  recordedOn: IsoDate,
  confirm: OdometerConfirmations = {}
): OdometerCheck {
  const last = latestReading(readings);
  if (!last) return { ok: true };
  if (km < last.km) {
    return confirm.meterReplaced ? { ok: true } : { ok: false, reason: "LOWER_THAN_LAST", lastKm: last.km };
  }
  const days = Math.max(1, daysBetween(last.recorded_on, recordedOn));
  const kmPerDay = (km - last.km) / days;
  if (kmPerDay > MAX_KM_PER_DAY && !confirm.jumpConfirmed) {
    return { ok: false, reason: "IMPLAUSIBLE_JUMP", lastKm: last.km, kmPerDay: Math.round(kmPerDay) };
  }
  return { ok: true };
}
