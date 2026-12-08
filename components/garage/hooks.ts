"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { getDb, META } from "@/lib/garage/db/dexie";
import { useGarageApp } from "@/components/garage/garage-app";
import { evaluateBike, latestReading, sortByUrgency, type ItemEvaluation } from "@/lib/garage/domain/reminders";
import { effectiveTier } from "@/lib/garage/domain/limits";
import { todayIso } from "@/lib/garage/domain/dates";
import type { Bike, Entitlement, GarageDocument, OdometerReading, Tier } from "@/lib/garage/types";

export function useProfile() {
  const { user } = useGarageApp();
  /** undefined = loading, null = no profile yet. */
  return useLiveQuery(async () => (user ? ((await getDb().profiles.get(user.id)) ?? null) : null), [user?.id]);
}

/** Active bikes, oldest first. `undefined` while loading. */
export function useBikes(): Bike[] | undefined {
  return useLiveQuery(async () => {
    const bikes = await getDb().bikes.toArray();
    return bikes.filter((b) => !b.deleted_at).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  }, []);
}

export function useBike(id: string | null) {
  return useLiveQuery(async () => (id ? (await getDb().bikes.get(id)) ?? null : null), [id]);
}

export function useReadings(bikeId: string | null): OdometerReading[] | undefined {
  return useLiveQuery(async () => (bikeId ? getDb().odometer_readings.where("bike_id").equals(bikeId).toArray() : []), [bikeId]);
}

export interface DashboardEntry extends ItemEvaluation {
  bike: Bike;
}

export interface DashboardData {
  bikes: Bike[];
  entries: DashboardEntry[];
  documents: { doc: GarageDocument; bike: Bike; daysLeft: number }[];
  staleBikes: { bike: Bike; daysSince: number | null }[];
  defaultDailyKm: number;
}

export function useDashboard(): DashboardData | undefined {
  const profile = useProfile();
  const dailyKm = profile?.default_daily_km ?? 30;
  return useLiveQuery(async () => {
    const db = getDb();
    const today = todayIso();
    const bikes = (await db.bikes.toArray()).filter((b) => !b.deleted_at);
    const ids = bikes.map((b) => b.id);
    const [items, readings, docs] = await Promise.all([
      db.maintenance_items.where("bike_id").anyOf(ids).toArray(),
      db.odometer_readings.where("bike_id").anyOf(ids).toArray(),
      db.documents.where("bike_id").anyOf(ids).toArray(),
    ]);
    const entries: DashboardEntry[] = [];
    const staleBikes: DashboardData["staleBikes"] = [];
    for (const bike of bikes) {
      const r = readings.filter((x) => x.bike_id === bike.id);
      const evals = evaluateBike(items.filter((i) => i.bike_id === bike.id), { readings: r, defaultDailyKm: dailyKm, today });
      entries.push(...evals.map((e) => ({ ...e, bike })));
      const latest = latestReading(r);
      const since = latest ? Math.round((Date.parse(today) - Date.parse(latest.recorded_on)) / 86_400_000) : null;
      if (since == null || since > 14) staleBikes.push({ bike, daysSince: since });
    }
    const documents = docs
      .filter((d) => !d.deleted_at && d.expires_on)
      .map((d) => ({ doc: d, bike: bikes.find((b) => b.id === d.bike_id)!, daysLeft: Math.round((Date.parse(d.expires_on!) - Date.parse(today)) / 86_400_000) }))
      .filter((d) => d.bike && d.daysLeft <= 30)
      .sort((a, b) => a.daysLeft - b.daysLeft);
    return { bikes, entries: sortByUrgency(entries), documents, staleBikes, defaultDailyKm: dailyKm };
  }, [dailyKm]);
}

export interface Plan {
  tier: Tier;
  rawTier: Tier;
  expiresAt: string | null;
  paywallEnabled: boolean;
}

export function usePlan(): Plan {
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [ent, pw] = await Promise.all([db.meta.get(META.entitlement), db.meta.get(META.paywallEnabled)]);
    return { ent: (ent?.value as Entitlement | undefined) ?? { tier: "free" as Tier, expires_at: null }, paywall: Boolean(pw?.value) };
  }, []);
  const ent = data?.ent ?? { tier: "free" as Tier, expires_at: null };
  return { tier: effectiveTier(ent, new Date()), rawTier: ent.tier, expiresAt: ent.expires_at, paywallEnabled: data?.paywall ?? false };
}
