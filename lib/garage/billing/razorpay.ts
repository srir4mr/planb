import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/garage/env";

const API = "https://api.razorpay.com/v1";

function authHeader() {
  return "Basic " + Buffer.from(`${serverEnv("RAZORPAY_KEY_ID")}:${serverEnv("RAZORPAY_KEY_SECRET")}`).toString("base64");
}

export type ProPlan = "pro_monthly" | "pro_yearly";

export function planId(plan: ProPlan): string {
  return plan === "pro_monthly" ? serverEnv("RAZORPAY_PLAN_PRO_MONTHLY") : serverEnv("RAZORPAY_PLAN_PRO_YEARLY");
}

/** Billing cycles before the subscription ends: 10 years either way. */
const TOTAL_COUNT: Record<ProPlan, number> = { pro_monthly: 120, pro_yearly: 10 };

export async function createSubscription(plan: ProPlan, userId: string): Promise<{ id: string }> {
  const res = await fetch(`${API}/subscriptions`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify({ plan_id: planId(plan), total_count: TOTAL_COUNT[plan], customer_notify: 1, notes: { user_id: userId, plan } }),
  });
  if (!res.ok) throw new Error(`Razorpay create subscription ${res.status}: ${await res.text()}`);
  return (await res.json()) as { id: string };
}

export async function cancelSubscription(subscriptionId: string): Promise<void> {
  const res = await fetch(`${API}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify({ cancel_at_cycle_end: 0 }),
  });
  // 400 = already cancelled/completed; treat as done.
  if (!res.ok && res.status !== 400) throw new Error(`Razorpay cancel ${res.status}: ${await res.text()}`);
}

/** HMAC-SHA256 of the raw body with the webhook secret, constant-time compare. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const GRACE_DAYS = 3;

export type EntitlementChange =
  | { kind: "activate"; userId: string; subscriptionId: string; expiresAt: string }
  | { kind: "keep"; userId: string; subscriptionId: string }
  | { kind: "halt"; userId: string; subscriptionId: string }
  | { kind: "ignore" };

/** Maps a Razorpay webhook event to an entitlement change (SPEC 3.10). Pure, unit-tested. */
export function entitlementChangeFor(event: {
  event: string;
  payload?: { subscription?: { entity?: { id?: string; current_end?: number | null; notes?: Record<string, string> | unknown[] } } };
}): EntitlementChange {
  const sub = event.payload?.subscription?.entity;
  const notes = sub?.notes && !Array.isArray(sub.notes) ? (sub.notes as Record<string, string>) : {};
  const userId = notes.user_id;
  if (!sub?.id || !userId) return { kind: "ignore" };
  switch (event.event) {
    case "subscription.activated":
    case "subscription.charged": {
      const end = sub.current_end ? sub.current_end * 1000 : Date.now() + 31 * 86_400_000;
      return { kind: "activate", userId, subscriptionId: sub.id, expiresAt: new Date(end + GRACE_DAYS * 86_400_000).toISOString() };
    }
    case "subscription.cancelled":
    case "subscription.completed":
      return { kind: "keep", userId, subscriptionId: sub.id };
    case "subscription.halted":
      return { kind: "halt", userId, subscriptionId: sub.id };
    default:
      return { kind: "ignore" };
  }
}
