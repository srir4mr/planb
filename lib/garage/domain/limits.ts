/** Paywall trigger logic (SPEC 4.3). Mirrors the server-side checks in sync_push / photo_quota_ok. */
import type { Tier } from "@/lib/garage/types";

export const FREE_LIMITS = { bikes: 2, photos: 10 } as const;

export const PRICING = {
  proMonthlyPaise: 9_900,
  proYearlyPaise: 99_900,
  fleetPerBikePaise: 7_900,
} as const;

/** ₹99 × 12 − ₹999 = ₹189. */
export const YEARLY_SAVING_PAISE = PRICING.proMonthlyPaise * 12 - PRICING.proYearlyPaise;

export function effectiveTier(e: { tier: Tier; expires_at: string | null }, now: Date): Tier {
  return e.tier !== "free" && (e.expires_at === null || new Date(e.expires_at) > now) ? e.tier : "free";
}

export const canAddBike = (tier: Tier, activeBikes: number, paywallEnabled: boolean) =>
  !paywallEnabled || tier !== "free" || activeBikes < FREE_LIMITS.bikes;

export const canAddPhoto = (tier: Tier, storedPhotos: number, paywallEnabled: boolean) =>
  !paywallEnabled || tier !== "free" || storedPhotos < FREE_LIMITS.photos;

export const SOFT_PROMPT = { afterServiceLogs: 3, cooldownDays: 30 } as const;

/** Soft "Keep every bill forever with Pro" banner (dismissible, max once per 30 days, paywall on only). */
export function shouldShowSoftPrompt(args: {
  paywallEnabled: boolean;
  tier: Tier;
  serviceLogCount: number;
  lastDismissedAt: string | null;
  now: Date;
}): boolean {
  if (!args.paywallEnabled || args.tier !== "free") return false;
  if (args.serviceLogCount < SOFT_PROMPT.afterServiceLogs) return false;
  if (!args.lastDismissedAt) return true;
  const elapsedDays = (args.now.getTime() - new Date(args.lastDismissedAt).getTime()) / 86_400_000;
  return elapsedDays >= SOFT_PROMPT.cooldownDays;
}

export type UpgradeReason = "bikes" | "photos" | "bills";
