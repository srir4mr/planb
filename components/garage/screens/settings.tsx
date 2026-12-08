"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Banner, Card, Field, PageHeader, Spinner } from "@/components/garage/ui";
import { InstallButton } from "@/components/garage/install-button";
import { useGarageApp } from "@/components/garage/garage-app";
import { usePlan, useProfile } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { LOCALES, isLocale } from "@/lib/garage/i18n";
import { saveProfile } from "@/lib/garage/data/actions";
import { currentSubscription, disablePush, enablePush, pushSupport, type PushSupport } from "@/lib/garage/push/client";
import { wipeLocal } from "@/lib/garage/db/dexie";
import { configureSync } from "@/lib/garage/sync/engine";
import { getSupabaseBrowser } from "@/lib/garage/supabase/client";

export function SettingsScreen() {
  const { t, formatDate } = useT();
  const router = useRouter();
  const { user, online, locale, setLocale, signOut } = useGarageApp();
  const profile = useProfile();
  const plan = usePlan();
  const [km, setKm] = useState("");
  const [support, setSupport] = useState<PushSupport>("unsupported");
  const [pushOn, setPushOn] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) setKm(String(profile.default_daily_km));
  }, [profile]);

  useEffect(() => {
    const s = pushSupport();
    setSupport(s);
    if (s === "supported") currentSubscription().then((sub) => setPushOn(Boolean(sub)));
  }, []);

  if (!profile) return <Spinner />;

  const saveKm = async () => {
    const n = Number(km);
    if (Number.isInteger(n) && n >= 1 && n <= 500 && n !== profile.default_daily_km) await saveProfile({ locale: profile.locale, defaultDailyKm: n });
    else setKm(String(profile.default_daily_km));
  };

  const planLabel =
    plan.tier === "pro" ? t("settings.planPro") : plan.tier === "fleet" ? t("settings.planFleet") : !plan.paywallEnabled ? t("settings.planBeta") : t("settings.planFree");

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/garage/account", { method: "DELETE" });
      // 401 on a repeat call means the account is already gone: treat as success (SPEC 3.11).
      if (res.status !== 202 && res.status !== 401) throw new Error(String(res.status));
      configureSync(null);
      await disablePush().catch(() => undefined);
      await getSupabaseBrowser()?.auth.signOut().catch(() => undefined);
      await wipeLocal();
      window.localStorage.removeItem("planb-garage-consent-at");
      router.replace("/garage/onboarding");
    } catch {
      setDeleteError(t("errors.generic"));
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="space-y-5">
        <Card className="space-y-4">
          <Field label={t("settings.language")} htmlFor="lang">
            <Select id="lang" value={locale} onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}>
              {LOCALES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("settings.kmPerDay")} htmlFor="kmpd">
            <Input id="kmpd" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} onBlur={saveKm} />
          </Field>
        </Card>

        <Card className="space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-widest text-foreground-muted">{t("settings.reminders")}</p>
          {support === "ios-needs-install" && <p className="text-sm text-foreground-muted">{t("push.iosHint")}</p>}
          {support === "unsupported" && <p className="text-sm text-foreground-muted">{t("push.unsupported")}</p>}
          {support === "supported" && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{pushOn ? t("push.enabled") : t("push.enable")}</span>
              <input
                type="checkbox"
                className="h-6 w-6 accent-[#C96A2E]"
                checked={pushOn}
                onChange={async (e) => {
                  setPushMsg(null);
                  if (e.target.checked) {
                    const r = await enablePush();
                    setPushOn(r === "enabled");
                    if (r === "denied") setPushMsg(t("push.denied"));
                    if (r === "failed") setPushMsg(t("errors.generic"));
                  } else {
                    await disablePush();
                    setPushOn(false);
                  }
                }}
              />
            </label>
          )}
          {pushMsg && <p className="text-xs text-racing-light">{pushMsg}</p>}
          <InstallButton className="w-full" />
        </Card>

        <Link href="/garage/upgrade">
          <Card className="flex items-center justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-foreground-muted">{t("settings.plan")}</p>
              <p className="mt-1 font-semibold">{planLabel}</p>
              {plan.tier !== "free" && plan.expiresAt && <p className="text-xs text-foreground-muted">{t("settings.validUntil", { date: formatDate(plan.expiresAt) })}</p>}
            </div>
            {plan.tier === "free" && plan.paywallEnabled ? <span className="text-sm font-semibold text-accent">{t("settings.upgrade")}</span> : <ChevronRight className="h-4 w-4" />}
          </Card>
        </Link>

        <Card className="space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-widest text-foreground-muted">{t("settings.account")}</p>
          {user?.email && <p className="text-sm">{t("settings.signedInAs", { email: user.email })}</p>}
          <Link href="/garage/privacy" className="block text-sm font-semibold text-accent">
            {t("settings.privacy")}
          </Link>
          <Button
            variant="outline"
            className="w-full"
            onClick={async () => {
              await disablePush().catch(() => undefined);
              await signOut();
              router.replace("/garage/onboarding");
            }}
          >
            <LogOut className="h-4 w-4" /> {t("settings.signOut")}
          </Button>
          {!showDelete ? (
            <Button variant="ghost" className="w-full text-racing-light" onClick={() => setShowDelete(true)}>
              <Trash2 className="h-4 w-4" /> {t("settings.deleteAccount")}
            </Button>
          ) : (
            <div className="space-y-3 rounded-md border border-racing-light/40 bg-racing/10 p-3">
              <p className="text-sm">{t("settings.deleteConfirm")}</p>
              {!online && <Banner tone="warn">{t("errors.offlineAction")}</Banner>}
              <Field label={t("settings.deleteType")} htmlFor="del">
                <Input id="del" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
              </Field>
              {deleteError && <p className="text-xs text-racing-light">{deleteError}</p>}
              <Button variant="racing" className="w-full" disabled={confirmText !== "DELETE" || deleting || !online} onClick={deleteAccount}>
                {deleting ? t("settings.deleting") : t("settings.deleteAccount")}
              </Button>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
