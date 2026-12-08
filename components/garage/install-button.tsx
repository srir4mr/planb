"use client";

import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/garage/ui";
import { useT } from "@/lib/garage/i18n/use-t";
import { isIos, isStandalone } from "@/lib/garage/push/client";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** F12: custom install button on Android (beforeinstallprompt); instructions on iOS. */
export function InstallButton({ className }: { className?: string }) {
  const { t } = useT();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"none" | "prompt" | "ios" | "installed">("none");

  useEffect(() => {
    if (isStandalone()) return setMode("installed");
    if (isIos()) return setMode("ios");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "none") return null;
  if (mode === "installed") return <p className={className}>✓ {t("install.installed")}</p>;
  if (mode === "ios")
    return (
      <Banner className={className}>
        <p className="mb-1 flex items-center gap-2 font-semibold">
          <Share className="h-4 w-4 text-accent" /> {t("install.iosTitle")}
        </p>
        <p className="text-foreground-muted">{t("install.iosSteps")}</p>
      </Banner>
    );
  return (
    <Button
      className={className}
      variant="outline"
      onClick={async () => {
        if (!deferred) return;
        await deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice.outcome === "accepted") setMode("installed");
        setDeferred(null);
      }}
    >
      <Download className="h-4 w-4" /> {t("install.button")}
    </Button>
  );
}
