import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/garage/supabase/server";

export const dynamic = "force-dynamic";

/** Google OAuth (PKCE) lands here; exchange the code for a session cookie and resume onboarding. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const safeNext = next && next.startsWith("/garage") ? next : "/garage/onboarding?step=profile";
  const supabase = getSupabaseServer();
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
  }
  return NextResponse.redirect(new URL("/garage/onboarding?step=signin&error=1", url.origin));
}
