"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Banner, Checkbox, Field, Spinner } from "@/components/garage/ui";
import { InstallButton } from "@/components/garage/install-button";
import { useGarageApp } from "@/components/garage/garage-app";
import { useBikes, useProfile } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { LOCALES } from "@/lib/garage/i18n";
import { createBike, saveProfile } from "@/lib/garage/data/actions";
import { getMeta, META, setMeta } from "@/lib/garage/db/dexie";
import { todayIso } from "@/lib/garage/domain/dates";
import { cn } from "@/lib/utils";

const CONSENT_KEY = "planb-garage-consent-at";
const MARKETPLACE_GARAGE_KEY = "planb-marketplace-garage-v1";

type Step = "language" | "consent" | "signin" | "profile" | "import" | "install";

interface MarketplaceVehicle {
  id: string;
  brand: string;
  model: string;
  year?: number;
}

function readMarketplaceGarage(): MarketplaceVehicle[] {
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_GARAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { vehicles?: MarketplaceVehicle[] };
    return (parsed.vehicles ?? []).filter((v) => v && v.id !== "seed-1" && v.brand && v.model);
  } catch {
    return [];
  }
}

function Shell({ title, body, children }: { title: string; body?: string; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <div className="flex min-h-[100dvh] flex-col justify-center gap-6 py-10">
      <p className="heading-eyebrow">{t("app.name")}</p>
      <h1 className="font-display text-3xl font-bold uppercase leading-tight tracking-tightest">{title}</h1>
      {body && <p className="text-sm leading-relaxed text-foreground-muted">{body}</p>}
      {children}
    </div>
  );
}

export function OnboardingScreen() {
  const { t, locale } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { ready, user, configured, setLocale, signInWithGoogle, initialSyncDone } = useGarageApp();
  const profile = useProfile();
  const bikes = useBikes();
  const requested = (params.get("step") as Step | null) ?? null;

  const [consent, setConsent] = useState(false);
  const [kmPerDay, setKmPerDay] = useState("30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? t("onboarding.signInError") : null);
  const [imports, setImports] = useState<{ v: MarketplaceVehicle; selected: boolean; km: string }[]>([]);

  useEffect(() => {
    setConsent(Boolean(window.localStorage.getItem(CONSENT_KEY)));
  }, []);

  const step: Step = useMemo(() => {
    if (user) {
      if (requested === "import" || requested === "install") return requested;
      return "profile";
    }
    if (requested === "consent" || requested === "signin") return requested;
    return "language";
  }, [user, requested]);

  // Guard rails that need navigation happen in effects, never during render.
  useEffect(() => {
    if (step === "signin" && !window.localStorage.getItem(CONSENT_KEY)) router.replace("/garage/onboarding?step=consent");
    if (step === "import") {
      const found = readMarketplaceGarage();
      if (!found.length) router.replace("/garage/onboarding?step=install");
      else setImports((prev) => (prev.length ? prev : found.map((v) => ({ v, selected: true, km: "" }))));
    }
  }, [step, router]);

  // Returning user with a profile (e.g. new device after first pull): straight to the app.
  useEffect(() => {
    if (step === "profile" && profile && initialSyncDone && !busy) router.replace("/garage");
  }, [step, profile, initialSyncDone, busy, router]);

  if (!ready || (step === "profile" && !busy && (profile === undefined || !initialSyncDone || profile))) return <Spinner label={t("app.loading")} />;

  const go = (s: Step) => router.push(`/garage/onboarding?step=${s}`);

  if (step === "language") {
    return (
      <Shell title={t("onboarding.languageTitle")} body={t("app.tagline")}>
        <div className="grid grid-cols-2 gap-3">
          {LOCALES.map((l) => (
            <button
              key={l.value}
              onClick={() => setLocale(l.value)}
              className={cn("h-20 rounded-md border text-lg font-semibold", locale === l.value ? "border-accent bg-accent/10 text-accent" : "border-border bg-surface")}
            >
              {l.label}
            </button>
          ))}
        </div>
        <Button onClick={() => go("consent")}>{t("app.next")}</Button>
      </Shell>
    );
  }

  if (step === "consent") {
    return (
      <Shell title={t("onboarding.consentTitle")} body={t("onboarding.consentBody")}>
        <Link href="/garage/privacy" className="text-sm font-semibold text-accent underline underline-offset-4">
          {t("onboarding.readPrivacy")}
        </Link>
        <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} label={t("onboarding.consentCheckbox")} />
        <Button
          disabled={!consent}
          onClick={() => {
            window.localStorage.setItem(CONSENT_KEY, new Date().toISOString());
            go("signin");
          }}
        >
          {t("app.next")}
        </Button>
      </Shell>
    );
  }

  if (step === "signin") {
    return (
      <Shell title={t("onboarding.signInTitle")} body={t("onboarding.signInBody")}>
        {!configured && <Banner tone="error">Supabase is not configured for this deployment (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).</Banner>}
        {error && <Banner tone="error">{error}</Banner>}
        <Button
          disabled={busy || !configured}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await signInWithGoogle();
            } catch {
              setError(t("onboarding.signInError"));
              setBusy(false);
            }
          }}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4">
            <path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.7 14.55 2.7 12 2.7 6.87 2.7 2.7 6.87 2.7 12s4.17 9.3 9.3 9.3c5.37 0 8.93-3.77 8.93-9.09 0-.61-.07-1.08-.16-1.11z" />
          </svg>
          {t("onboarding.signInGoogle")}
        </Button>
      </Shell>
    );
  }

  if (step === "profile") {
    const n = Number(kmPerDay);
    const valid = Number.isInteger(n) && n >= 1 && n <= 500;
    return (
      <Shell title={t("onboarding.kmPerDayTitle")} body={t("onboarding.kmPerDayBody")}>
        <Field label={t("settings.kmPerDay")} htmlFor="kmpd" error={kmPerDay && !valid ? t("log.invalidNumber") : undefined}>
          <Input id="kmpd" inputMode="numeric" value={kmPerDay} onChange={(e) => setKmPerDay(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Button
          disabled={!valid || busy}
          onClick={async () => {
            setBusy(true);
            await saveProfile({ locale, defaultDailyKm: n, consentAt: window.localStorage.getItem(CONSENT_KEY) ?? new Date().toISOString() });
            const offered = await getMeta<boolean>(META.importOffered, false);
            go(!offered && readMarketplaceGarage().length ? "import" : "install");
          }}
        >
          {t("app.next")}
        </Button>
      </Shell>
    );
  }

  if (step === "import") {
    if (!imports.length) return <Spinner />;
    const selected = imports.filter((i) => i.selected);
    const valid = selected.every((i) => /^\d+$/.test(i.km));
    return (
      <Shell title={t("onboarding.importTitle")} body={t("onboarding.importBody")}>
        <div className="space-y-3">
          {imports.map((row, idx) => (
            <div key={row.v.id} className="space-y-2 rounded-md border border-border bg-surface p-3">
              <Checkbox
                checked={row.selected}
                onChange={(e) => setImports((s) => s.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r)))}
                label={`${row.v.brand} ${row.v.model}${row.v.year ? ` (${row.v.year})` : ""}`}
              />
              {row.selected && (
                <Input
                  inputMode="numeric"
                  placeholder={t("bikes.odometer")}
                  value={row.km}
                  onChange={(e) => setImports((s) => s.map((r, i) => (i === idx ? { ...r, km: e.target.value.replace(/\D/g, "") } : r)))}
                />
              )}
            </div>
          ))}
        </div>
        <Button
          disabled={busy || !selected.length || !valid}
          onClick={async () => {
            setBusy(true);
            const today = todayIso();
            for (const { v, km } of selected) {
              await createBike({ brand: v.brand, model: v.model, year: v.year ?? null, nickname: v.model, regNumber: null, odometerKm: Number(km), lastServiceOn: today, lastServiceKm: Number(km), today });
            }
            await setMeta(META.importOffered, true);
            go("install");
          }}
        >
          {t("onboarding.importButton")}
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            await setMeta(META.importOffered, true);
            go("install");
          }}
        >
          {t("onboarding.importSkip")}
        </Button>
      </Shell>
    );
  }

  return (
    <Shell title={t("onboarding.installTitle")} body={t("onboarding.installBody")}>
      <InstallButton />
      <Button onClick={() => router.replace(bikes?.length ? "/garage" : "/garage/bikes/new")}>{t("onboarding.finish")}</Button>
    </Shell>
  );
}
