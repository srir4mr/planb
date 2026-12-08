import type { CatalogModel } from "@/lib/garage/catalog/schema";
import type { Entitlement, IsoTime, SyncTableName, SyncTables } from "@/lib/garage/types";

export type ChangeSet = { [K in SyncTableName]: SyncTables[K][] };

export interface PushRequest {
  device_id: string;
  batch_id: string;
  changes: Partial<ChangeSet>;
}

export interface PushRejection {
  table: SyncTableName;
  id: string;
  code: string;
  message: string;
}

export interface PushResponse {
  batch_id: string;
  applied: number;
  skipped_stale: number;
  rejected: PushRejection[];
  server_time: IsoTime;
}

export interface PullResponse {
  server_time: IsoTime;
  changes: ChangeSet;
  entitlement: Entitlement;
  paywall_enabled: boolean;
  catalog_version: number;
  has_more: boolean;
}

export type UploadResult = "ok" | "quota" | "error";

/** Everything sync needs from the network. Supabase in the app, a fake in tests. */
export interface SyncTransport {
  push(req: PushRequest): Promise<PushResponse>;
  pull(since: IsoTime | null): Promise<PullResponse>;
  uploadFile(path: string, blob: Blob): Promise<UploadResult>;
  fetchCatalog(afterVersion: number): Promise<CatalogModel[]>;
}

export function emptyChangeSet(): ChangeSet {
  return {
    profiles: [],
    bikes: [],
    odometer_readings: [],
    maintenance_items: [],
    service_logs: [],
    service_log_items: [],
    documents: [],
    fuel_logs: [],
  };
}
