"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Sparkles, X } from "lucide-react";
import { Banner } from "@/components/garage/ui";
import type { Plan } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { getDb, META, setMeta } from "@/lib/garage/db/dexie";
import { shouldShowSoftPrompt } from "@/lib/garage/domain/limits";

/** SPEC 4.3 #3: soft prompt after the 3rd service log, max once per 30 days, only when paywall is on. */
export function SoftUpgradeBanner({ plan }: { plan: Plan }) {
  const { t } = useT();
  const state = useLiveQuery(async () => {
    const db = getDb();
    const [count, dismissed] = await Promise.all([db.service_logs.filter((l) => !l.deleted_at).count(), db.meta.get(META.softPromptDismissedAt)]);
    return { count, dismissed: (dismissed?.value as string | undefined) ?? null };
  }, []);
  if (!state) return null;
  const show = shouldShowSoftPrompt({ paywallEnabled: plan.paywallEnabled, tier: plan.tier, serviceLogCount: state.count, lastDismissedAt: state.dismissed, now: new Date() });
  if (!show) return null;
  return (
    <Banner className="flex items-center gap-3 border-gold/40 bg-gold/10">
      <Sparkles className="h-5 w-5 shrink-0 text-gold" />
      <span className="flex-1 font-semibold">{t("upgrade.softBanner")}</span>
      <Link href="/garage/upgrade?reason=bills" className="shrink-0 font-semibold text-gold">
        {t("upgrade.softCta")}
      </Link>
      <button aria-label={t("upgrade.dismiss")} onClick={() => setMeta(META.softPromptDismissedAt, new Date().toISOString())} className="p-1 text-foreground-muted">
        <X className="h-4 w-4" />
      </button>
    </Banner>
  );
}
