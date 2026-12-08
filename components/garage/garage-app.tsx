"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { LocaleContext } from "@/lib/garage/i18n/use-t";
import { isLocale } from "@/lib/garage/i18n";
import { getSupabaseBrowser } from "@/lib/garage/supabase/client";
import { supabaseTransport } from "@/lib/garage/sync/supabase-transport";
import { bindUser, configureSync, getSyncState, onSyncState, syncNow, type SyncState } from "@/lib/garage/sync/engine";
import { getDb, getMeta, META, wipeLocal } from "@/lib/garage/db/dexie";
import { saveProfile } from "@/lib/garage/data/actions";
import { SW_SCOPE, SW_URL } from "@/lib/garage/pages";
import type { Locale } from "@/lib/garage/types";

const LOCALE_KEY = "planb-garage-locale";

export interface GarageUser {
  id: string;
  email: string | null;
}

interface GarageContextValue {
  ready: boolean;
  configured: boolean;
  user: GarageUser | null;
  online: boolean;
  syncState: SyncState;
  /** True once the first sync after sign-in has finished (or failed). */
  initialSyncDone: boolean;
  locale: Locale;
  setLocale: (l: Locale) => Promise<void>;
  signInWithGoogle: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | null>(null);

export function useGarageApp(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) throw new Error("useGarageApp must be used inside <GarageApp>");
  return ctx;
}

export function GarageApp({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => getSupabaseBrowser(), []);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<GarageUser | null>(null);
  const [online, setOnline] = useState(true);
  const [syncState, setSyncState] = useState<SyncState>(getSyncState());
  const [initialSyncDone, setInitialSyncDone] = useState(false);
  const [storedLocale, setStoredLocale] = useState<Locale>("en");

  const profile = useLiveQuery(() => (user ? getDb().profiles.get(user.id) : undefined), [user?.id]);
  const locale: Locale = profile?.locale ?? storedLocale;

  useEffect(() => {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    if (isLocale(saved)) setStoredLocale(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "ta" ? "ta" : "en";
  }, [locale]);

  // Online/offline + sync status.
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => {
      setOnline(true);
      void syncNow();
    };
    const down = () => setOnline(false);
    const visible = () => {
      if (document.visibilityState === "visible") void syncNow();
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    document.addEventListener("visibilitychange", visible);
    const off = onSyncState(setSyncState);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      document.removeEventListener("visibilitychange", visible);
      off();
    };
  }, []);

  // Service worker (production only; Serwist disables it in dev).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }).catch((err) => console.warn("[garage] SW registration failed", err));
  }, []);

  // Auth. The session lives in cookies; offline we fall back to the last signed-in user on this device.
  useEffect(() => {
    let cancelled = false;
    const activate = async (u: GarageUser | null) => {
      if (cancelled) return;
      if (u) {
        await bindUser(u.id);
        if (supabase) configureSync(supabaseTransport(supabase));
        setUser(u);
        setReady(true);
        await syncNow();
        if (!cancelled) setInitialSyncDone(true);
      } else {
        configureSync(null);
        setUser(null);
        setReady(true);
      }
    };

    (async () => {
      const localUserId = await getMeta<string | null>(META.userId, null);
      if (!supabase) {
        await activate(null);
        return;
      }
      const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      const s = data.session;
      if (s) await activate({ id: s.user.id, email: s.user.email ?? null });
      else if (localUserId && !navigator.onLine) await activate({ id: localUserId, email: null });
      else await activate(null);
    })();

    const sub = supabase?.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) void activate({ id: session.user.id, email: session.user.email ?? null });
      if (event === "SIGNED_OUT") void activate(null);
    });
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, [supabase]);

  const setLocale = useCallback(
    async (l: Locale) => {
      window.localStorage.setItem(LOCALE_KEY, l);
      setStoredLocale(l);
      if (user && profile) await saveProfile({ locale: l, defaultDailyKm: profile.default_daily_km });
    },
    [user, profile]
  );

  const signInWithGoogle = useCallback(
    async (next?: string) => {
      if (!supabase) throw new Error("Supabase is not configured");
      const redirectTo = new URL("/garage/auth/callback", window.location.origin);
      if (next) redirectTo.searchParams.set("next", next);
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo.toString() } });
      if (error) throw error;
    },
    [supabase]
  );

  const signOut = useCallback(async () => {
    configureSync(null);
    await supabase?.auth.signOut().catch(() => undefined);
    await wipeLocal();
    setUser(null);
  }, [supabase]);

  const value = useMemo<GarageContextValue>(
    () => ({ ready, configured: Boolean(supabase), user, online, syncState, initialSyncDone, locale, setLocale, signInWithGoogle, signOut }),
    [ready, supabase, user, online, syncState, initialSyncDone, locale, setLocale, signInWithGoogle, signOut]
  );

  return (
    <GarageContext.Provider value={value}>
      <LocaleContext.Provider value={locale}>
        {/* Letter-spacing breaks Tamil conjuncts, so the site's wide tracking is switched off in Tamil. */}
        <div lang={locale} className={locale === "ta" ? "[&_*]:!tracking-normal" : undefined}>
          {children}
        </div>
      </LocaleContext.Provider>
    </GarageContext.Provider>
  );
}
