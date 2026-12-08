import { en, type Dictionary } from "@/lib/garage/i18n/en";
import { ta } from "@/lib/garage/i18n/ta";
import type { IsoDate, Locale } from "@/lib/garage/types";

export const DICTIONARIES: Record<Locale, Dictionary> = { en, ta };
export const LOCALES: { value: Locale; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ta", label: "தமிழ்" },
];

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Dictionary>;

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const value = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], DICTIONARIES[locale]);
  const template = typeof value === "string" ? value : key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (name in vars ? String(vars[name]) : `{${name}}`));
}

/** en-IN grouping in both languages (riders read digits in Latin script). */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
}

/** `DD MMM YYYY`, e.g. 08 Dec 2026. */
export function formatDate(iso: IsoDate | string, locale: Locale): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return new Intl.DateTimeFormat(locale === "ta" ? "ta-IN" : "en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function isLocale(v: unknown): v is Locale {
  return v === "en" || v === "ta";
}
