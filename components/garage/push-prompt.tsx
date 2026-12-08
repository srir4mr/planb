"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/garage/ui";
import { useBikes } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { currentSubscription, enablePush, pushSupport, type PushSupport } from "@/lib/garage/push/client";
import { getMeta, META, setMeta } from "@/lib/garage/db/dexie";

const REASK_DAYS = 14;

/** F11: opt-in only after the first bike exists, never on first page load. */
export function PushPrompt() {
  const { t } = useT();
  const bikes = useBikes();
  const [visible, setVisible] = useState(false);
  const [support, setSupport] = useState<PushSupport>("unsupported");
  const [result, setResult] = useState<"denied" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!bikes?.length) return;
    (async () => {
      const s = pushSupport();
      setSupport(s);
      if (s === "unsupported") return;
      if (s === "supported" && (Notification.permission === "denied" || (await currentSubscription()))) return;
      const dismissed = await getMeta<string | null>(META.pushPromptDismissedAt, null);
      if (dismissed && Date.now() - Date.parse(dismissed) < REASK_DAYS * 86_400_000) return;
      setVisible(true);
    })();
  }, [bikes?.length]);

  if (!visible) return null;

  const dismiss = async () => {
    await setMeta(META.pushPromptDismissedAt, new Date().toISOString());
    setVisible(false);
  };

  return (
    <Banner className="relative space-y-3 pr-10">
      <button onClick={dismiss} aria-label={t("push.later")} className="absolute right-2 top-2 p-1 text-foreground-muted">
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-center gap-2 font-semibold">
        <Bell className="h-4 w-4 text-accent" /> {t("push.promptTitle")}
      </div>
      {support === "ios-needs-install" ? (
        <p className="text-foreground-muted">{t("push.iosHint")}</p>
      ) : (
        <>
          <p className="text-foreground-muted">{t("push.promptBody")}</p>
          <p className="text-xs text-foreground-muted">{t("push.androidHint")}</p>
          {result === "denied" && <p className="text-xs text-racing-light">{t("push.denied")}</p>}
          {result === "failed" && <p className="text-xs text-racing-light">{t("errors.generic")}</p>}
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await enablePush();
              setBusy(false);
              if (r === "enabled") setVisible(false);
              else setResult(r);
            }}
          >
            {t("push.enable")}
          </Button>
        </>
      )}
    </Banner>
  );
}
