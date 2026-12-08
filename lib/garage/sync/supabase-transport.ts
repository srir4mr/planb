"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { catalogModelSchema, type CatalogModel } from "@/lib/garage/catalog/schema";
import type { PullResponse, PushResponse, SyncTransport, UploadResult } from "@/lib/garage/sync/transport";

import { STORAGE_BUCKET } from "@/lib/garage/sync/storage";
export { STORAGE_BUCKET };

export function supabaseTransport(supabase: SupabaseClient): SyncTransport {
  return {
    async push(req) {
      const { data, error } = await supabase.rpc("sync_push", req);
      if (error) throw error;
      return data as PushResponse;
    },
    async pull(since) {
      const { data, error } = await supabase.rpc("sync_pull", { since });
      if (error) throw error;
      return data as PullResponse;
    },
    async uploadFile(path, blob): Promise<UploadResult> {
      const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (!error) return "ok";
      const msg = `${error.message}`.toLowerCase();
      if (msg.includes("already exists") || msg.includes("duplicate")) return "ok";
      if (msg.includes("row-level security") || msg.includes("policy") || msg.includes("unauthorized")) return "quota";
      return "error";
    },
    async fetchCatalog(afterVersion): Promise<CatalogModel[]> {
      const { data, error } = await supabase
        .from("catalog_models")
        .select("*, catalog_intervals(*)")
        .gt("catalog_version", afterVersion);
      if (error) throw error;
      return (data ?? []).flatMap((row: Record<string, unknown>) => {
        const parsed = catalogModelSchema.safeParse({
          ...row,
          intervals: ((row.catalog_intervals as Array<Record<string, unknown>>) ?? []).map(({ model_id: _m, ...i }) => i),
        });
        return parsed.success ? [parsed.data] : [];
      });
    },
  };
}
