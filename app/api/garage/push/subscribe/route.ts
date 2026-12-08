import { z } from "zod";
import { NextResponse } from "next/server";
import { apiError, internalError } from "@/lib/garage/api/errors";
import { getSessionUser } from "@/lib/garage/supabase/server";
import { getSupabaseAdmin } from "@/lib/garage/supabase/admin";

export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z.string().url().startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(8) }),
});
const unsubscribeSchema = z.object({ endpoint: z.string().url() });

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return apiError("UNAUTHENTICATED", "Sign in required");
  const parsed = subscribeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_FAILED", "Invalid push subscription", { issues: parsed.error.issues });
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("push_subscriptions")
      .upsert(
        {
          user_id: user.id,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
        },
        { onConflict: "endpoint" }
      )
      .select("id")
      .single();
    if (error) throw error;
    return NextResponse.json({ id: data.id }, { status: 201 });
  } catch (err) {
    return internalError(err);
  }
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return apiError("UNAUTHENTICATED", "Sign in required");
  const parsed = unsubscribeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("VALIDATION_FAILED", "endpoint is required");
  try {
    const { error } = await getSupabaseAdmin()
      .from("push_subscriptions")
      .delete()
      .eq("user_id", user.id)
      .eq("endpoint", parsed.data.endpoint);
    if (error) throw error;
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return internalError(err);
  }
}
