"use client";

import { createContext, useCallback, useContext } from "react";
import type { Locale } from "@/lib/garage/types";
import { formatDate, translate, type MessageKey } from "@/lib/garage/i18n";

export const LocaleContext = createContext<Locale>("en");

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useT() {
  const locale = useContext(LocaleContext);
  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale]
  );
  const fd = useCallback((iso: string) => formatDate(iso, locale), [locale]);
  return { t, locale, formatDate: fd };
}
