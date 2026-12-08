"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, FileText, Gauge, ShoppingBag, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner, Card, EmptyState, PageHeader, Spinner, StatusChip } from "@/components/garage/ui";
import { useDashboard, usePlan, type DashboardEntry } from "@/components/garage/hooks";
import { PushPrompt } from "@/components/garage/push-prompt";
import { SoftUpgradeBanner } from "@/components/garage/soft-upgrade";
import { useT } from "@/lib/garage/i18n/use-t";
import { formatNumber } from "@/lib/garage/i18n";
import { shopPartsHref } from "@/lib/garage/catalog/category-map";

function DueRow({ e }: { e: DashboardEntry }) {
  const { t } = useT();
  const lines: string[] = [];
  if (e.kmLeft != null) lines.push(e.kmLeft >= 0 ? t("dashboard.kmLeft", { n: formatNumber(e.kmLeft) }) : t("dashboard.kmOver", { n: formatNumber(-e.kmLeft) }));
  if (e.daysLeft != null) lines.push(e.daysLeft > 0 ? t("dashboard.daysLeft", { n: e.daysLeft }) : e.daysLeft === 0 ? t("dashboard.dueToday") : t("dashboard.daysOver", { n: -e.daysLeft }));
  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{t(`itemCodes.${e.itemCode}`)}</p>
          <p className="truncate text-xs text-foreground-muted">{e.bike.nickname}</p>
        </div>
        <StatusChip status={e.status} />
      </div>
      <p className="text-sm text-foreground">
        {lines.join(" · ")}
        {e.isEstimated && e.kmLeft != null && (
          <span className="ml-2 rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-foreground-muted">{t("dashboard.estimated")}</span>
        )}
      </p>
      {e.isGeneric && <p className="text-xs text-foreground-muted">{t("dashboard.generic")}</p>}
      <div className="flex gap-2">
        <Link href={shopPartsHref(e.bike.brand, e.bike.model, e.itemCode)} className="flex-1">
          <Button size="sm" className="w-full">
            <ShoppingBag className="h-4 w-4" /> {t("dashboard.shopParts")}
          </Button>
        </Link>
        <Link href={`/garage/log/service?bike=${e.bike.id}&item=${e.itemCode}`} className="flex-1">
          <Button size="sm" variant="outline" className="w-full">
            <Wrench className="h-4 w-4" /> {t("dashboard.markDone")}
          </Button>
        </Link>
      </div>
    </Card>
  );
}

export function DashboardScreen() {
  const { t } = useT();
  const data = useDashboard();
  const plan = usePlan();
  const [showAll, setShowAll] = useState(false);

  if (!data) return <Spinner label={t("app.loading")} />;

  if (data.bikes.length === 0) {
    return (
      <>
        <PageHeader title={t("app.name")} />
        <EmptyState
          title={t("dashboard.emptyTitle")}
          body={t("dashboard.emptyBody")}
          action={
            <Link href="/garage/bikes/new">
              <Button>{t("dashboard.addBike")}</Button>
            </Link>
          }
        />
      </>
    );
  }

  const due = data.entries.filter((e) => e.status !== "OK");
  const upcoming = data.entries.filter((e) => e.status === "OK").slice(0, showAll ? undefined : 3);

  return (
    <>
      <PageHeader title={t("dashboard.title")} />
      <div className="space-y-4">
        <PushPrompt />
        <SoftUpgradeBanner plan={plan} />

        {data.staleBikes.map(({ bike, daysSince }) => (
          <Banner key={bike.id} tone="warn" className="flex items-center gap-3">
            <Gauge className="h-5 w-5 shrink-0 text-warning" />
            <span className="flex-1">
              <strong>{bike.nickname}</strong> · {t("dashboard.estimatedHint", { n: daysSince ?? "–" })}
            </span>
            <Link href={`/garage/log/odometer?bike=${bike.id}`} className="shrink-0 font-semibold text-accent">
              {t("dashboard.updateOdometer")}
            </Link>
          </Banner>
        ))}

        {data.documents.length > 0 && (
          <section className="space-y-2">
            <h2 className="heading-eyebrow">{t("dashboard.documents")}</h2>
            {data.documents.map(({ doc, bike, daysLeft }) => (
              <Card key={doc.id} className="flex items-center gap-3">
                {daysLeft < 0 ? <AlertTriangle className="h-5 w-5 text-racing-light" /> : <FileText className="h-5 w-5 text-warning" />}
                <div className="flex-1">
                  <p className="font-semibold">
                    {t(`docTypes.${doc.doc_type}`)} · {bike.nickname}
                  </p>
                  <p className="text-xs text-foreground-muted">
                    {daysLeft > 0 ? t("dashboard.docExpiresIn", { n: daysLeft }) : daysLeft === 0 ? t("dashboard.docExpiresToday") : t("dashboard.docExpired", { n: -daysLeft })}
                  </p>
                </div>
                <Link href={`/garage/log/document?bike=${bike.id}&type=${doc.doc_type}`} className="text-sm font-semibold text-accent">
                  {t("app.edit")}
                </Link>
              </Card>
            ))}
          </section>
        )}

        <section className="space-y-3">
          {due.length === 0 ? <Banner tone="success">{t("dashboard.allGood")}</Banner> : due.map((e) => <DueRow key={e.itemId} e={e} />)}
        </section>

        {upcoming.length > 0 && (
          <section className="space-y-2 pt-2">
            {upcoming.map((e) => (
              <div key={e.itemId} className="flex items-center justify-between border-b border-border-hair py-2 text-sm">
                <span className="truncate">
                  {t(`itemCodes.${e.itemCode}`)} <span className="text-foreground-muted">· {e.bike.nickname}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-foreground-muted">
                  {e.kmLeft != null ? t("dashboard.kmLeft", { n: formatNumber(e.kmLeft) }) : e.daysLeft != null ? t("dashboard.daysLeft", { n: e.daysLeft }) : ""}
                </span>
              </div>
            ))}
            {!showAll && data.entries.filter((e) => e.status === "OK").length > 3 && (
              <button onClick={() => setShowAll(true)} className="w-full py-2 text-sm font-semibold text-accent">
                +{data.entries.filter((e) => e.status === "OK").length - 3}
              </button>
            )}
          </section>
        )}
      </div>
    </>
  );
}
