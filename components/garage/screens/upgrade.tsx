"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner, Card, PageHeader } from "@/components/garage/ui";
import { useGarageApp } from "@/components/garage/garage-app";
import { usePlan } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { FREE_LIMITS, effectiveTier } from "@/lib/garage/domain/limits";
import { syncNow } from "@/lib/garage/sync/engine";
import { getDb, META } from "@/lib/garage/db/dexie";
import type { Entitlement } from "@/lib/garage/types";
import { cn } from "@/lib/utils";

type PlanChoice = "pro_yearly" | "pro_monthly";

interface RazorpayCtor {
  new (opts: Record<string, unknown>): { open: () => void; on: (ev: string, cb: () => void) => void };
}

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay failed to load")));
    s.onerror = () => reject(new Error("Razorpay failed to load"));
    document.head.appendChild(s);
  });
}

async function currentTier() {
  const row = await getDb().meta.get(META.entitlement);
  const ent = (row?.value as Entitlement | undefined) ?? { tier: "free", expires_at: null };
  return effectiveTier(ent, new Date());
}

/** After Checkout success, poll sync_pull every 3 s for up to 30 s until the tier changes (SPEC 4.3). */
async function waitForPro(): Promise<boolean> {
  for (let i = 0; i < 10; i++) {
    await syncNow();
    if ((await currentTier()) !== "free") return true;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

export function UpgradeScreen() {
  const { t } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const { user, online } = useGarageApp();
  const plan = usePlan();
  const [choice, setChoice] = useState<PlanChoice>("pro_yearly");
  const [state, setState] = useState<"idle" | "starting" | "processing" | "success" | "pending" | "failed" | "conflict">("idle");
  const reason = params.get("reason");

  const reasonText = reason === "bikes" ? t("upgrade.reasonBikes") : reason === "photos" ? t("upgrade.reasonPhotos") : reason === "bills" ? t("upgrade.reasonBills") : null;

  const start = async () => {
    setState("starting");
    try {
      const res = await fetch("/api/garage/billing/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: choice }) });
      if (res.status === 409) return setState("conflict");
      if (!res.ok) throw new Error(String(res.status));
      const { subscription_id, key_id } = (await res.json()) as { subscription_id: string; key_id: string };
      const Razorpay = await loadCheckout();
      const rzp = new Razorpay({
        key: key_id,
        subscription_id,
        name: "Plan B Garage",
        description: choice === "pro_yearly" ? t("upgrade.yearly") : t("upgrade.monthly"),
        prefill: { email: user?.email ?? undefined },
        theme: { color: "#C96A2E" },
        modal: { ondismiss: () => setState("idle") },
        handler: async () => {
          setState("processing");
          setState((await waitForPro()) ? "success" : "pending");
        },
      });
      rzp.on("payment.failed", () => setState("failed"));
      rzp.open();
    } catch {
      setState("failed");
    }
  };

  const isPaid = plan.tier !== "free";

  return (
    <>
      <PageHeader title={t("upgrade.title")} back="/garage/settings" />
      <div className="space-y-5">
        {reasonText && <Banner tone="warn">{reasonText}</Banner>}
        {!plan.paywallEnabled && <Banner tone="success">{t("upgrade.freeDuringLaunch")}</Banner>}

        <Card className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-hair text-left">
                <th className="p-3" />
                <th className="p-3 font-mono text-[11px] uppercase tracking-widest text-foreground-muted">{t("upgrade.free")}</th>
                <th className="p-3 font-mono text-[11px] uppercase tracking-widest text-gold">{t("upgrade.pro")}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border-hair">
                <td className="p-3">{t("upgrade.bikes")}</td>
                <td className="p-3">{FREE_LIMITS.bikes}</td>
                <td className="p-3 font-semibold">{t("upgrade.unlimited")}</td>
              </tr>
              <tr className="border-b border-border-hair">
                <td className="p-3">{t("upgrade.photos")}</td>
                <td className="p-3">{FREE_LIMITS.photos}</td>
                <td className="p-3 font-semibold">{t("upgrade.unlimited")}</td>
              </tr>
              <tr>
                <td className="p-3">{t("upgrade.reminders")}</td>
                <td className="p-3">
                  <Check className="h-4 w-4 text-success" />
                </td>
                <td className="p-3">
                  <Check className="h-4 w-4 text-success" />
                </td>
              </tr>
            </tbody>
          </table>
        </Card>

        {isPaid && state !== "success" ? (
          <Banner tone="success">{t("upgrade.alreadyPro")}</Banner>
        ) : plan.paywallEnabled ? (
          <>
            <div className="grid gap-3">
              {(["pro_yearly", "pro_monthly"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setChoice(p)}
                  className={cn("flex items-center justify-between rounded-md border p-4 text-left", choice === p ? "border-gold bg-gold/10" : "border-border bg-surface")}
                >
                  <span className="font-semibold">{p === "pro_yearly" ? t("upgrade.yearly") : t("upgrade.monthly")}</span>
                  {p === "pro_yearly" && <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-background">{t("upgrade.save")}</span>}
                </button>
              ))}
            </div>
            {!online && <Banner tone="warn">{t("upgrade.needOnline")}</Banner>}
            {state === "processing" && <Banner>{t("upgrade.processing")}</Banner>}
            {state === "pending" && <Banner tone="warn">{t("upgrade.pending")}</Banner>}
            {state === "failed" && <Banner tone="error">{t("upgrade.failed")}</Banner>}
            {state === "conflict" && <Banner tone="success">{t("upgrade.alreadyPro")}</Banner>}
            <Button className="w-full" disabled={!online || state === "starting" || state === "processing"} onClick={start}>
              {t("upgrade.cta")}
            </Button>
            <p className="text-center text-xs text-foreground-muted">{t("upgrade.cancelAnytime")}</p>
          </>
        ) : (
          <Button variant="outline" className="w-full" onClick={() => router.back()}>
            {t("app.back")}
          </Button>
        )}
        {state === "success" && <Banner tone="success">{t("upgrade.success")}</Banner>}
      </div>
    </>
  );
}
