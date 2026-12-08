import { z } from "zod";
import { NextResponse } from "next/server";
import { apiError, internalError } from "@/lib/garage/api/errors";
import { getSessionUser } from "@/lib/garage/supabase/server";
import { getSupabaseAdmin } from "@/lib/garage/supabase/admin";
import { createSubscription } from "@/lib/garage/billing/razorpay";
import { effectiveTier } from "@/lib/garage/domain/limits";
import type { Tier } from "@/lib/garage/types";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ plan: z.enum(["pro_monthly", "pro_yearly"]) });

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return apiError("UNAUTHENTICATED", "Sign in required");
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_FAILED", "plan must be pro_monthly or pro_yearly");
  try {
    const { data: ent, error } = await getSupabaseAdmin()
      .from("entitlements")
      .select("tier, expires_at, source")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    if (ent && ent.source !== "beta" && effectiveTier({ tier: ent.tier as Tier, expires_at: ent.expires_at }, new Date()) !== "free") {
      return apiError("CONFLICT", "You already have an active Pro plan");
    }
    const sub = await createSubscription(parsed.data.plan, user.id);
    return NextResponse.json({ subscription_id: sub.id, key_id: process.env.RAZORPAY_KEY_ID });
  } catch (err) {
    return internalError(err);
  }
}
