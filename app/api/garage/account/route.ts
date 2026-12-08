import { NextResponse } from "next/server";
import { apiError, internalError } from "@/lib/garage/api/errors";
import { getSessionUser, getSupabaseServer } from "@/lib/garage/supabase/server";
import { getSupabaseAdmin } from "@/lib/garage/supabase/admin";
import { cancelSubscription } from "@/lib/garage/billing/razorpay";
import { STORAGE_BUCKET } from "@/lib/garage/sync/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** F14 / DPDP: cancel billing, delete files, delete the auth user (cascades every row). */
export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return apiError("UNAUTHENTICATED", "Sign in required");
  const db = getSupabaseAdmin();
  try {
    const { data: ent } = await db.from("entitlements").select("razorpay_subscription_id").eq("user_id", user.id).maybeSingle();
    if (ent?.razorpay_subscription_id) await cancelSubscription(ent.razorpay_subscription_id);

    const bucket = db.storage.from(STORAGE_BUCKET);
    for (;;) {
      const { data: files, error } = await bucket.list(user.id, { limit: 1000 });
      if (error) throw error;
      if (!files?.length) break;
      const { error: rmErr } = await bucket.remove(files.map((f) => `${user.id}/${f.name}`));
      if (rmErr) throw rmErr;
      if (files.length < 1000) break;
    }

    const { error: delErr } = await db.auth.admin.deleteUser(user.id);
    if (delErr) throw delErr;
    await getSupabaseServer()?.auth.signOut().catch(() => undefined);
    return NextResponse.json({ status: "deleted" }, { status: 202 });
  } catch (err) {
    return internalError(err);
  }
}
