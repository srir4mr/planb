/**
 * Decides whether a user gets today's summary push and what it says (SPEC 1.3). Pure, unit-tested.
 */
import { createHash } from "node:crypto";
import { translate } from "@/lib/garage/i18n";
import {
  DOC_REMINDER_DAYS,
  documentDaysLeft,
  evaluateBike,
  isOdometerStale,
  sortByUrgency,
  type ItemEvaluation,
} from "@/lib/garage/domain/reminders";
import type { Bike, GarageDocument, IsoDate, Locale, MaintenanceItem, OdometerReading } from "@/lib/garage/types";

export interface UserSnapshot {
  locale: Locale;
  defaultDailyKm: number;
  bikes: Bike[];
  items: MaintenanceItem[];
  readings: OdometerReading[];
  documents: GarageDocument[];
}

export interface PushState {
  lastPushAt: string | null;
  lastDigest: string | null;
  lastStaleNudgeAt: string | null;
}

export interface PushDecision {
  send: boolean;
  digest: string;
  staleNudge: boolean;
  payload: { title: string; body: string; url: string } | null;
}

const short = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 8);
const DAY_MS = 86_400_000;

/** Digest = sorted short hashes of `itemId:status` for every non-OK item. Lets us detect *new* entries. */
export function digestOf(evals: Pick<ItemEvaluation, "itemId" | "status">[]): string {
  return evals
    .filter((e) => e.status !== "OK")
    .map((e) => short(`${e.itemId}:${e.status}`))
    .sort()
    .join(",");
}

/** Calendar date in IST, which is what "per day" means for our users. */
export function istDate(d: Date): IsoDate {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export function decidePush(user: UserSnapshot, state: PushState, now: Date): PushDecision {
  const today = istDate(now);
  const liveBikes = user.bikes.filter((b) => !b.deleted_at);
  const label = (code: MaintenanceItem["item_code"]) => translate(user.locale, `itemCodes.${code}`);

  const perBike = liveBikes.map((bike) => {
    const readings = user.readings.filter((r) => r.bike_id === bike.id);
    const evals = evaluateBike(
      user.items.filter((i) => i.bike_id === bike.id),
      { readings, defaultDailyKm: user.defaultDailyKm, today }
    );
    return { bike, readings, evals };
  });

  const allEvals = perBike.flatMap((b) => b.evals);
  const digest = digestOf(allEvals);
  const previous = new Set((state.lastDigest ?? "").split(",").filter(Boolean));
  const newlyDue = digest.split(",").filter(Boolean).some((h) => !previous.has(h));

  const docHits = user.documents
    .filter((d) => !d.deleted_at && liveBikes.some((b) => b.id === d.bike_id))
    .map((d) => ({ doc: d, days: documentDaysLeft(d.expires_on, today) }))
    .filter((x): x is { doc: GarageDocument; days: number } => x.days != null && (DOC_REMINDER_DAYS as readonly number[]).includes(x.days))
    .sort((a, b) => a.days - b.days);

  const anyStale = perBike.some((b) => isOdometerStale(b.readings, today));
  const staleAllowed = !state.lastStaleNudgeAt || now.getTime() - Date.parse(state.lastStaleNudgeAt) >= 7 * DAY_MS;
  const staleNudge = liveBikes.length > 0 && anyStale && staleAllowed;

  const alreadyToday = state.lastPushAt != null && istDate(new Date(state.lastPushAt)) === today;
  const send = !alreadyToday && (newlyDue || docHits.length > 0 || staleNudge);
  if (!send) return { send: false, digest, staleNudge: false, payload: null };

  const lines: string[] = [];
  if (newlyDue) {
    const worst = perBike
      .map((b) => ({ bike: b.bike, due: sortByUrgency(b.evals.filter((e) => e.status !== "OK")) }))
      .filter((b) => b.due.length)
      .sort((a, b) => b.due.length - a.due.length);
    for (const { bike, due } of worst.slice(0, 2)) {
      const names = due.slice(0, 2).map((e) => label(e.itemCode)).join(", ");
      const more = due.length > 2 ? ` ${translate(user.locale, "push.bodyMore", { n: due.length - 2 })}` : "";
      lines.push(translate(user.locale, "push.bodyItems", { bike: bike.nickname, items: names + more }));
    }
  }
  for (const { doc, days } of docHits.slice(0, 2)) {
    const bike = liveBikes.find((b) => b.id === doc.bike_id)!;
    const docName = translate(user.locale, `docTypes.${doc.doc_type}`);
    lines.push(
      days === 0
        ? translate(user.locale, "push.bodyDocsToday", { doc: docName, bike: bike.nickname })
        : translate(user.locale, "push.bodyDocs", { doc: docName, bike: bike.nickname, n: days })
    );
  }
  if (staleNudge && lines.length === 0) lines.push(translate(user.locale, "push.bodyStale"));

  return {
    send: true,
    digest,
    staleNudge: staleNudge && lines.length === 1 && !newlyDue && docHits.length === 0,
    payload: { title: translate(user.locale, "push.titleDue"), body: lines.join("\n"), url: "/garage" },
  };
}
