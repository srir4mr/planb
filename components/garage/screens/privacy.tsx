"use client";

import { PageHeader } from "@/components/garage/ui";
import { useT } from "@/lib/garage/i18n/use-t";
import { PRIVACY, PRIVACY_UPDATED } from "@/lib/garage/i18n/privacy";
import { useGarageApp } from "@/components/garage/garage-app";

export function PrivacyScreen() {
  const { t, locale, formatDate } = useT();
  const { user } = useGarageApp();
  return (
    <>
      <PageHeader title={t("privacy.title")} back={user ? "/garage/settings" : "/garage/onboarding?step=consent"} />
      <article className="space-y-6 pb-10 text-sm leading-relaxed">
        <p className="font-mono text-xs text-foreground-muted">{formatDate(PRIVACY_UPDATED)}</p>
        {PRIVACY[locale].map((s) => (
          <section key={s.heading} className="space-y-2">
            <h2 className="font-display text-base font-bold uppercase tracking-tight">{s.heading}</h2>
            {s.body.map((p, i) => (
              <p key={i} className="text-foreground-muted">
                {p}
              </p>
            ))}
          </section>
        ))}
      </article>
    </>
  );
}
