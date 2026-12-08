"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useGarageApp } from "@/components/garage/garage-app";
import { useProfile } from "@/components/garage/hooks";
import { Spinner } from "@/components/garage/ui";
import { useT } from "@/lib/garage/i18n/use-t";

/** Screens behind sign-in + consent. Sends first-timers through onboarding. */
export function RequireAccount({ children }: { children: ReactNode }) {
  const { ready, user, initialSyncDone } = useGarageApp();
  const profile = useProfile();
  const router = useRouter();
  const { t } = useT();

  // On a new device the profile arrives with the first pull, so only redirect once that has finished.
  const needsOnboarding = ready && (!user || (profile === null && initialSyncDone));

  useEffect(() => {
    if (!needsOnboarding) return;
    router.replace(user ? "/garage/onboarding?step=profile" : "/garage/onboarding");
  }, [needsOnboarding, user, router]);

  if (!ready || !user || !profile) return <Spinner label={t("app.loading")} />;
  return <>{children}</>;
}
