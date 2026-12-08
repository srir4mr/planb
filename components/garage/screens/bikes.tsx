"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, Fuel, FileText, Gauge, Plus, Settings2, Trash2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Banner, Card, DateInput, EmptyState, Field, PageHeader, Spinner, StatusChip } from "@/components/garage/ui";
import { useBike, useBikes, usePlan, useProfile } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { formatNumber } from "@/lib/garage/i18n";
import { BIKE_BRANDS } from "@/lib/marketplace/types";
import { BIKE_MODELS_BY_BRAND } from "@/lib/marketplace/data/bikes";
import { canAddBike } from "@/lib/garage/domain/limits";
import { createBike, deleteBike } from "@/lib/garage/data/actions";
import { todayIso } from "@/lib/garage/domain/dates";
import { evaluateBike, latestReading, sortByUrgency } from "@/lib/garage/domain/reminders";
import { averageKmPerLitre, fuelEfficiency } from "@/lib/garage/domain/fuel";
import { formatInr, sumPaise } from "@/lib/garage/domain/money";
import { getDb } from "@/lib/garage/db/dexie";

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 30 }, (_, i) => CURRENT_YEAR + 1 - i);

export function BikesListScreen() {
  const { t } = useT();
  const bikes = useBikes();
  const plan = usePlan();
  const router = useRouter();
  const readings = useLiveQuery(() => getDb().odometer_readings.toArray(), []);
  if (!bikes) return <Spinner />;
  const add = () => router.push(canAddBike(plan.tier, bikes.length, plan.paywallEnabled) ? "/garage/bikes/new" : "/garage/upgrade?reason=bikes");
  return (
    <>
      <PageHeader
        title={t("bikes.title")}
        action={
          <button onClick={add} aria-label={t("bikes.add")} className="flex h-10 w-10 items-center justify-center text-accent">
            <Plus className="h-5 w-5" />
          </button>
        }
      />
      {bikes.length === 0 ? (
        <EmptyState title={t("dashboard.emptyTitle")} body={t("dashboard.emptyBody")} action={<Button onClick={add}>{t("bikes.add")}</Button>} />
      ) : (
        <div className="space-y-3">
          {bikes.map((b) => {
            const latest = latestReading((readings ?? []).filter((r) => r.bike_id === b.id));
            return (
              <Link key={b.id} href={`/garage/bikes/view?id=${b.id}`}>
                <Card className="mb-3 flex items-center gap-3 transition-colors hover:border-accent">
                  <div className="flex-1">
                    <p className="font-display text-lg font-bold uppercase tracking-tight">{b.nickname}</p>
                    <p className="text-xs text-foreground-muted">
                      {b.brand} {b.model}
                      {b.year ? ` · ${b.year}` : ""}
                      {b.reg_number ? ` · ${b.reg_number}` : ""}
                    </p>
                  </div>
                  {latest && <span className="font-mono text-xs text-foreground-muted">{formatNumber(latest.km)} km</span>}
                  <ChevronRight className="h-4 w-4 text-foreground-muted" />
                </Card>
              </Link>
            );
          })}
          <Button variant="outline" className="w-full" onClick={add}>
            <Plus className="h-4 w-4" /> {t("bikes.add")}
          </Button>
        </div>
      )}
    </>
  );
}

const intString = (max = 2_000_000) =>
  z.string().regex(/^\d+$/, "invalid").refine((v) => Number(v) <= max, "invalid");

const bikeSchema = z
  .object({
    brand: z.string().min(1, "required"),
    model: z.string().min(1, "required"),
    year: z.string(),
    nickname: z.string().max(40),
    regNumber: z.string().max(20),
    odometerKm: intString(),
    lastServiceOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    lastServiceKm: z.string(),
  })
  .refine((v) => v.lastServiceKm === "" || /^\d+$/.test(v.lastServiceKm), { path: ["lastServiceKm"], message: "invalid" })
  .refine((v) => v.lastServiceKm === "" || Number(v.lastServiceKm) <= Number(v.odometerKm), { path: ["lastServiceKm"], message: "invalid" })
  .refine((v) => v.lastServiceOn <= todayIso(), { path: ["lastServiceOn"], message: "invalid" });
type BikeForm = z.infer<typeof bikeSchema>;

export function NewBikeScreen() {
  const { t } = useT();
  const router = useRouter();
  const bikes = useBikes();
  const plan = usePlan();
  const [saving, setSaving] = useState(false);
  const today = todayIso();
  const form = useForm<BikeForm>({
    resolver: zodResolver(bikeSchema),
    defaultValues: { brand: "", model: "", year: String(CURRENT_YEAR), nickname: "", regNumber: "", odometerKm: "", lastServiceOn: today, lastServiceKm: "" },
  });
  const brand = form.watch("brand");
  const models = useMemo(() => (brand ? (BIKE_MODELS_BY_BRAND as Record<string, string[]>)[brand] ?? [] : []), [brand]);

  useEffect(() => {
    if (bikes && !canAddBike(plan.tier, bikes.length, plan.paywallEnabled)) router.replace("/garage/upgrade?reason=bikes");
  }, [bikes, plan, router]);

  const err = (k: keyof BikeForm) => (form.formState.errors[k] ? (form.formState.errors[k]?.message === "required" ? t("app.required") : t("log.invalidNumber")) : undefined);

  const onSubmit = form.handleSubmit(async (v) => {
    setSaving(true);
    const km = Number(v.odometerKm);
    const { bike, isGeneric } = await createBike({
      brand: v.brand,
      model: v.model,
      year: v.year ? Number(v.year) : null,
      nickname: v.nickname,
      regNumber: v.regNumber || null,
      odometerKm: km,
      lastServiceOn: v.lastServiceOn,
      lastServiceKm: v.lastServiceKm === "" ? km : Number(v.lastServiceKm),
      today,
    });
    router.replace(`/garage/bikes/view?id=${bike.id}${isGeneric ? "&generic=1" : ""}`);
  });

  return (
    <>
      <PageHeader title={t("bikes.add")} back="/garage/bikes" />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label={t("bikes.brand")} htmlFor="brand" error={err("brand")}>
          <Select id="brand" {...form.register("brand", { onChange: () => form.setValue("model", "") })}>
            <option value="">{t("bikes.select")}</option>
            {BIKE_BRANDS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("bikes.model")} htmlFor="model" error={err("model")}>
          <Select id="model" disabled={!brand} {...form.register("model")}>
            <option value="">{t("bikes.select")}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bikes.year")} htmlFor="year">
            <Select id="year" {...form.register("year")}>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`${t("bikes.nickname")} (${t("app.optional")})`} htmlFor="nickname">
            <Input id="nickname" maxLength={40} placeholder={form.watch("model") || ""} {...form.register("nickname")} />
          </Field>
        </div>
        <Field label={`${t("bikes.regNumber")} (${t("app.optional")})`} htmlFor="reg">
          <Input id="reg" autoCapitalize="characters" maxLength={20} placeholder="TN 37 AB 1234" {...form.register("regNumber")} />
        </Field>
        <Field label={t("bikes.odometer")} htmlFor="odo" error={err("odometerKm")}>
          <Input id="odo" inputMode="numeric" {...form.register("odometerKm")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("bikes.lastServiceDate")} htmlFor="lsd" error={err("lastServiceOn")}>
            <DateInput id="lsd" max={today} {...form.register("lastServiceOn")} />
          </Field>
          <Field label={t("bikes.lastServiceKm")} htmlFor="lsk" error={err("lastServiceKm")}>
            <Input id="lsk" inputMode="numeric" placeholder={form.watch("odometerKm") || ""} {...form.register("lastServiceKm")} />
          </Field>
        </div>
        <p className="text-xs text-foreground-muted">{t("bikes.lastServiceHint")}</p>
        <Button type="submit" className="w-full" disabled={saving}>
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </form>
    </>
  );
}

type TimelineEntry = { id: string; date: string; icon: typeof Wrench; title: string; detail?: string; amount?: number };

export function BikeDetailScreen() {
  const { t, formatDate } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const bike = useBike(id);
  const profile = useProfile();
  const data = useLiveQuery(async () => {
    if (!id) return null;
    const db = getDb();
    const [items, readings, services, fuel, docs] = await Promise.all([
      db.maintenance_items.where("bike_id").equals(id).toArray(),
      db.odometer_readings.where("bike_id").equals(id).toArray(),
      db.service_logs.where("bike_id").equals(id).toArray(),
      db.fuel_logs.where("bike_id").equals(id).toArray(),
      db.documents.where("bike_id").equals(id).toArray(),
    ]);
    return { items, readings, services: services.filter((s) => !s.deleted_at), fuel: fuel.filter((f) => !f.deleted_at), docs: docs.filter((d) => !d.deleted_at) };
  }, [id]);

  if (bike === undefined || data === undefined) return <Spinner />;
  if (!bike || !data || bike.deleted_at) {
    return (
      <>
        <PageHeader title="" back="/garage/bikes" />
        <EmptyState title={t("bikes.notFound")} body="" />
      </>
    );
  }

  const today = todayIso();
  const evals = sortByUrgency(evaluateBike(data.items, { readings: data.readings, defaultDailyKm: profile?.default_daily_km ?? 30, today }));
  const latest = latestReading(data.readings);
  const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const spendRows = [...data.services.map((s) => ({ d: s.done_on, p: s.total_cost_paise })), ...data.fuel.map((f) => ({ d: f.filled_on, p: f.amount_paise }))];
  const total = sumPaise(spendRows.map((r) => r.p));
  const last12 = sumPaise(spendRows.filter((r) => r.d >= yearAgo).map((r) => r.p));
  const kmpl = averageKmPerLitre(fuelEfficiency(data.fuel));
  const isGeneric = params.get("generic") === "1" || data.items.some((i) => i.is_generic && !i.is_custom);

  const timeline: TimelineEntry[] = [
    ...data.services.map((s) => ({ id: s.id, date: s.done_on, icon: Wrench, title: s.garage_name ? t("timeline.service", { garage: s.garage_name }) : t("timeline.serviceNoGarage"), detail: `${formatNumber(s.km)} km${s.notes ? ` · ${s.notes}` : ""}`, amount: s.total_cost_paise })),
    ...data.fuel.map((f) => ({ id: f.id, date: f.filled_on, icon: Fuel, title: t("timeline.fuel", { litres: formatNumber(Number(f.litres)) }), detail: `${formatNumber(f.km)} km`, amount: f.amount_paise })),
    ...data.docs.map((d) => ({ id: d.id, date: d.updated_at.slice(0, 10), icon: FileText, title: t("timeline.document", { doc: t(`docTypes.${d.doc_type}`) }), detail: d.expires_on ? `${t("log.expiresOn")}: ${formatDate(d.expires_on)}` : undefined })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader
        title={bike.nickname}
        back="/garage/bikes"
        action={
          <Link href={`/garage/bikes/items?id=${bike.id}`} aria-label={t("bikes.editIntervals")} className="flex h-10 w-10 items-center justify-center text-foreground-muted">
            <Settings2 className="h-5 w-5" />
          </Link>
        }
      />
      <div className="space-y-5">
        <p className="text-sm text-foreground-muted">
          {bike.brand} {bike.model}
          {bike.year ? ` · ${bike.year}` : ""}
          {bike.reg_number ? ` · ${bike.reg_number}` : ""}
        </p>
        {isGeneric && (
          <Banner tone="warn">
            {t("bikes.genericNotice")}{" "}
            <Link href={`/garage/bikes/items?id=${bike.id}`} className="font-semibold text-accent">
              {t("bikes.editIntervals")}
            </Link>
          </Banner>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Card>
            <p className="font-mono text-[10px] uppercase tracking-widest text-foreground-muted">{t("bikes.lastOdometer")}</p>
            <p className="mt-1 font-display text-xl font-bold">{latest ? `${formatNumber(latest.km)} km` : "—"}</p>
            {latest && <p className="text-xs text-foreground-muted">{formatDate(latest.recorded_on)}</p>}
          </Card>
          <Card>
            <p className="font-mono text-[10px] uppercase tracking-widest text-foreground-muted">{t("bikes.totalSpend")}</p>
            <p className="mt-1 font-display text-xl font-bold">{formatInr(total)}</p>
            <p className="text-xs text-foreground-muted">
              {t("bikes.spend12m")}: {formatInr(last12)}
            </p>
          </Card>
          {kmpl != null && (
            <Card className="col-span-2">
              <p className="font-mono text-[10px] uppercase tracking-widest text-foreground-muted">{t("bikes.fuelEconomy")}</p>
              <p className="mt-1 font-display text-xl font-bold">{t("bikes.kmpl", { n: formatNumber(kmpl) })}</p>
            </Card>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {[
            { href: `/garage/log/service?bike=${bike.id}`, icon: Wrench, label: t("log.service") },
            { href: `/garage/log/fuel?bike=${bike.id}`, icon: Fuel, label: t("log.fuel") },
            { href: `/garage/log/odometer?bike=${bike.id}`, icon: Gauge, label: t("log.odometer") },
            { href: `/garage/log/document?bike=${bike.id}`, icon: FileText, label: t("log.document") },
          ].map(({ href, icon: Icon, label }) => (
            <Link key={href} href={href} className="flex flex-col items-center gap-1 rounded-md border border-border bg-surface py-3 text-[11px] hover:border-accent">
              <Icon className="h-5 w-5 text-accent" />
              {label}
            </Link>
          ))}
        </div>

        <section className="space-y-2">
          {evals.map((e) => (
            <div key={e.itemId} className="flex items-center justify-between gap-2 border-b border-border-hair py-2 text-sm">
              <span className="truncate">{t(`itemCodes.${e.itemCode}`)}</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-xs text-foreground-muted">
                  {e.kmLeft != null ? (e.kmLeft >= 0 ? t("dashboard.kmLeft", { n: formatNumber(e.kmLeft) }) : t("dashboard.kmOver", { n: formatNumber(-e.kmLeft) })) : e.daysLeft != null ? (e.daysLeft >= 0 ? t("dashboard.daysLeft", { n: e.daysLeft }) : t("dashboard.daysOver", { n: -e.daysLeft })) : ""}
                </span>
                <StatusChip status={e.status} />
              </span>
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h2 className="heading-eyebrow">{t("bikes.timeline")}</h2>
          {timeline.length === 0 ? (
            <p className="text-sm text-foreground-muted">{t("bikes.noHistory")}</p>
          ) : (
            timeline.map((e) => (
              <div key={e.id} className="flex gap-3 border-b border-border-hair py-3">
                <e.icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{e.title}</p>
                  <p className="truncate text-xs text-foreground-muted">
                    {formatDate(e.date)}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </p>
                </div>
                {e.amount != null && e.amount > 0 && <span className="shrink-0 font-mono text-sm">{formatInr(e.amount)}</span>}
              </div>
            ))
          )}
        </section>

        <Button
          variant="ghost"
          className="w-full text-racing-light"
          onClick={async () => {
            if (!window.confirm(t("bikes.deleteConfirm"))) return;
            await deleteBike(bike.id);
            router.replace("/garage/bikes");
          }}
        >
          <Trash2 className="h-4 w-4" /> {t("bikes.delete")}
        </Button>
      </div>
    </>
  );
}

export function ItemsScreen() {
  const { t } = useT();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const items = useLiveQuery(async () => (id ? (await getDb().maintenance_items.where("bike_id").equals(id).toArray()).filter((i) => !i.deleted_at) : []), [id]);
  const [draft, setDraft] = useState<Record<string, { interval_km: string; interval_months: string; last_done_km: string; last_done_on: string; enabled: boolean }>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!items || Object.keys(draft).length) return;
    setDraft(
      Object.fromEntries(
        items.map((i) => [i.id, { interval_km: i.interval_km?.toString() ?? "", interval_months: i.interval_months?.toString() ?? "", last_done_km: i.last_done_km?.toString() ?? "", last_done_on: i.last_done_on ?? "", enabled: i.enabled }])
      )
    );
  }, [items, draft]);

  if (!items) return <Spinner />;
  const invalid = Object.values(draft).some((d) => d.enabled && !d.interval_km && !d.interval_months);

  return (
    <>
      <PageHeader title={t("items.title")} back={`/garage/bikes/view?id=${id}`} />
      <div className="space-y-3">
        {items.map((item) => {
          const d = draft[item.id];
          if (!d) return null;
          const set = (patch: Partial<typeof d>) => setDraft((s) => ({ ...s, [item.id]: { ...s[item.id], ...patch } }));
          const num = (v: string) => v.replace(/\D/g, "");
          return (
            <Card key={item.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{t(`itemCodes.${item.item_code}`)}</p>
                <label className="flex items-center gap-2 text-xs text-foreground-muted">
                  {t("items.enabled")}
                  <input type="checkbox" className="h-5 w-5 accent-[#C96A2E]" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
                </label>
              </div>
              {item.is_generic && !item.is_custom && <p className="text-xs text-warning">{t("dashboard.generic")}</p>}
              {d.enabled && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("items.intervalKm")}>
                      <Input inputMode="numeric" value={d.interval_km} onChange={(e) => set({ interval_km: num(e.target.value) })} />
                    </Field>
                    <Field label={t("items.intervalMonths")}>
                      <Input inputMode="numeric" value={d.interval_months} onChange={(e) => set({ interval_months: num(e.target.value) })} />
                    </Field>
                    <Field label={t("items.lastDoneKm")}>
                      <Input inputMode="numeric" value={d.last_done_km} onChange={(e) => set({ last_done_km: num(e.target.value) })} />
                    </Field>
                    <Field label={t("items.lastDoneOn")}>
                      <DateInput value={d.last_done_on} max={todayIso()} onChange={(e) => set({ last_done_on: e.target.value })} />
                    </Field>
                  </div>
                  {!d.interval_km && !d.interval_months && <p className="text-xs text-racing-light">{t("items.needOne")}</p>}
                </>
              )}
            </Card>
          );
        })}
        <Button
          className="sticky bottom-20 w-full"
          disabled={saving || invalid}
          onClick={async () => {
            setSaving(true);
            const { updateItems } = await import("@/lib/garage/data/actions");
            const toNum = (v: string) => (v === "" ? null : Number(v));
            const patches = items
              .map((i) => {
                const d = draft[i.id];
                const next = { interval_km: toNum(d.interval_km), interval_months: toNum(d.interval_months), last_done_km: toNum(d.last_done_km), last_done_on: d.last_done_on || null, enabled: d.enabled };
                const changed = next.interval_km !== i.interval_km || next.interval_months !== i.interval_months || next.last_done_km !== i.last_done_km || next.last_done_on !== i.last_done_on || next.enabled !== i.enabled;
                if (!changed) return null;
                const patch: Record<string, unknown> = { last_done_km: next.last_done_km, last_done_on: next.last_done_on, enabled: next.enabled };
                if (next.interval_km !== i.interval_km || next.interval_months !== i.interval_months) Object.assign(patch, { interval_km: next.interval_km, interval_months: next.interval_months });
                return { id: i.id, patch };
              })
              .filter((p): p is { id: string; patch: Record<string, unknown> } => p != null);
            if (patches.length) await updateItems(patches);
            router.replace(`/garage/bikes/view?id=${id}`);
          }}
        >
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </div>
    </>
  );
}
