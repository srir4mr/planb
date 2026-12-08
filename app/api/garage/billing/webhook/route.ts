import { NextResponse } from "next/server";
import { apiError, internalError } from "@/lib/garage/api/errors";
import { getSupabaseAdmin } from "@/lib/garage/supabase/admin";
import { entitlementChangeFor, verifyWebhookSignature } from "@/lib/garage/billing/razorpay";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"), secret)) {
    return apiError("UNAUTHENTICATED", "Invalid signature");
  }
  const eventId = req.headers.get("x-razorpay-event-id");
  if (!eventId) return apiError("VALIDATION_FAILED", "Missing x-razorpay-event-id");

  let event: Parameters<typeof entitlementChangeFor>[0];
  try {
    event = JSON.parse(raw);
  } catch {
    return apiError("VALIDATION_FAILED", "Body is not JSON");
  }

  const db = getSupabaseAdmin();
  const change = entitlementChangeFor(event);
  const userId = change.kind === "ignore" ? null : change.userId;

  try {
    // Idempotency: first writer wins; duplicates are acknowledged without side effects.
    const { error: dupErr } = await db.from("billing_events").insert({ event_id: eventId, user_id: userId, type: event.event, payload: event });
    if (dupErr) {
      if (dupErr.code === "23505") return NextResponse.json({ ok: true });
      throw dupErr;
    }

    if (change.kind === "activate") {
      const { error } = await db.from("entitlements").upsert(
        { user_id: change.userId, tier: "pro", source: "razorpay", razorpay_subscription_id: change.subscriptionId, expires_at: change.expiresAt, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
      if (error) throw error;
    } else if (change.kind === "halt") {
      const { error } = await db
        .from("entitlements")
        .update({ expires_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("user_id", change.userId)
        .eq("razorpay_subscription_id", change.subscriptionId);
      if (error) throw error;
    }
    // "keep": tier stays until expires_at; nothing to write.
    return NextResponse.json({ ok: true });
  } catch (err) {
    // Roll back the idempotency marker so Razorpay's retry can succeed.
    await db.from("billing_events").delete().eq("event_id", eventId);
    return internalError(err);
  }
}
