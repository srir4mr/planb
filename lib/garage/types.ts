export const ITEM_CODES = [
  "periodic_service",
  "engine_oil",
  "oil_filter",
  "air_filter",
  "spark_plug",
  "chain_lube",
  "chain_kit",
  "brake_pads_front",
  "brake_pads_rear",
  "brake_fluid",
  "tyre_front",
  "tyre_rear",
  "coolant",
  "battery",
] as const;
export type ItemCode = (typeof ITEM_CODES)[number];

export const DOC_TYPES = ["insurance", "puc", "rc", "licence"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export type ReadingSource = "manual" | "service" | "fuel" | "onboarding";
export type Tier = "free" | "pro" | "fleet";
export type Locale = "en" | "ta";

/** ISO date `YYYY-MM-DD`. */
export type IsoDate = string;
/** ISO timestamp. */
export type IsoTime = string;

interface Synced {
  id: string;
  updated_at: IsoTime;
}
interface UserOwned extends Synced {
  user_id: string;
  deleted_at: IsoTime | null;
}

export interface Profile extends Synced {
  locale: Locale;
  default_daily_km: number;
  consent_version: string;
  consent_at: IsoTime;
}

export interface Bike extends UserOwned {
  catalog_model_id: string | null;
  brand: string;
  model: string;
  year: number | null;
  nickname: string;
  reg_number: string | null;
  purchase_date: IsoDate | null;
}

export interface OdometerReading extends UserOwned {
  bike_id: string;
  km: number;
  recorded_on: IsoDate;
  source: ReadingSource;
  is_meter_reset: boolean;
}

export interface MaintenanceItem extends UserOwned {
  bike_id: string;
  item_code: ItemCode;
  interval_km: number | null;
  interval_months: number | null;
  last_done_km: number | null;
  last_done_on: IsoDate | null;
  enabled: boolean;
  is_custom: boolean;
  is_generic: boolean;
}

export interface ServiceLog extends UserOwned {
  bike_id: string;
  done_on: IsoDate;
  km: number;
  garage_name: string | null;
  total_cost_paise: number;
  notes: string | null;
  bill_photo_path: string | null;
}

export interface ServiceLogItem extends UserOwned {
  service_log_id: string;
  item_code: ItemCode;
  cost_paise: number;
}

export interface GarageDocument extends UserOwned {
  bike_id: string;
  doc_type: DocType;
  expires_on: IsoDate | null;
  photo_path: string | null;
}

export interface FuelLog extends UserOwned {
  bike_id: string;
  filled_on: IsoDate;
  km: number;
  litres: number;
  amount_paise: number;
  full_tank: boolean;
}

export interface Entitlement {
  tier: Tier;
  expires_at: IsoTime | null;
}

export interface SyncTables {
  profiles: Profile;
  bikes: Bike;
  odometer_readings: OdometerReading;
  maintenance_items: MaintenanceItem;
  service_logs: ServiceLog;
  service_log_items: ServiceLogItem;
  documents: GarageDocument;
  fuel_logs: FuelLog;
}
export type SyncTableName = keyof SyncTables;
/** FK-safe push order (parents first). */
export const SYNC_TABLES: SyncTableName[] = [
  "profiles",
  "bikes",
  "odometer_readings",
  "maintenance_items",
  "service_logs",
  "documents",
  "fuel_logs",
  "service_log_items",
];

export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION_FAILED"
  | "LIMIT_REACHED"
  | "CONFLICT"
  | "NOT_FOUND"
  | "INTERNAL";
