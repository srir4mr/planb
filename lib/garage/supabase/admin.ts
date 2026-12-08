import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, serverEnv } from "@/lib/garage/env";

let admin: SupabaseClient | null = null;

/** Service-role client. Server only: bypasses RLS. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(SUPABASE_URL || serverEnv("NEXT_PUBLIC_SUPABASE_URL"), serverEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
