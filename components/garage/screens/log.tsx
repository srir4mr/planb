"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FileText, Fuel, Gauge, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Banner, Checkbox, DateInput, EmptyState, Field, PageHeader, Spinner } from "@/components/garage/ui";
import { PhotoInput, type PickedPhoto } from "@/components/garage/photo-input";
import { useBikes, useReadings } from "@/components/garage/hooks";
import { useT } from "@/lib/garage/i18n/use-t";
import { formatNumber } from "@/lib/garage/i18n";
import { todayIso } from "@/lib/garage/domain/dates";
import { checkOdometer } from "@/lib/garage/domain/odometer";
import { rupeesToPaise, sumPaise } from "@/lib/garage/domain/money";
import { addOdometerReading, logFuel, logService, saveDocument, stagePhoto } from "@/lib/garage/data/actions";
import { DOC_TYPES, ITEM_CODES, type DocType, type ItemCode } from "@/lib/garage/types";
import { getDb } from "@/lib/garage/db/dexie";
import { cn } from "@/lib/utils";

export function LogChooserScreen() {
  const { t } = useT();
  const options = [
    { href: "/garage/log/service", icon: Wrench, label: t("log.service") },
    { href: "/garage/log/fuel", icon: Fuel, label: t("log.fuel") },
    { href: "/garage/log/odometer", icon: Gauge, label: t("log.odometer") },
    { href: "/garage/log/document", icon: FileText, label: t("log.document") },
  ];
  return (
    <>
      <PageHeader title={t("log.title")} />
      <div className="grid grid-cols-2 gap-3">
        {options.map(({ href, icon: Icon, label }) => (
          <Link key={href} href={href} className="flex aspect-square flex-col items-center justify-center gap-3 rounded-md border border-border bg-surface text-sm font-semibold hover:border-accent">
            <Icon className="h-8 w-8 text-accent" />
            {label}
          </Link>
        ))}
      </div>
    </>
  );
}

/** Resolves the target bike from ?bike= or lets the user pick. */
function useBikeChoice() {
  const params = useSearchParams();
  const bikes = useBikes();
  const [bikeId, setBikeId] = useState<string>(params.get("bike") ?? "");
  useEffect(() => {
    if (bikes && (!bikeId || !bikes.some((b) => b.id === bikeId)) && bikes.length) setBikeId(bikes[0].id);
  }, [bikes, bikeId]);
  return { bikes, bikeId, setBikeId, bike: bikes?.find((b) => b.id === bikeId) ?? null };
}

function BikePicker({ bikes, value, onChange }: { bikes: { id: string; nickname: string }[]; value: string; onChange: (id: string) => void }) {
  const { t } = useT();
  if (bikes.length < 2) return null;
  return (
    <Field label={t("log.bike")} htmlFor="bike">
      <Select id="bike" value={value} onChange={(e) => onChange(e.target.value)}>
        {bikes.map((b) => (
          <option key={b.id} value={b.id}>
            {b.nickname}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function NoBikes() {
  const { t } = useT();
  return (
    <EmptyState
      title={t("dashboard.emptyTitle")}
      body={t("log.noBikes")}
      action={
        <Link href="/garage/bikes/new">
          <Button>{t("bikes.add")}</Button>
        </Link>
      }
    />
  );
}

/** Shared odometer guard (F4) for service/fuel/odometer forms. Second submit confirms a big jump. */
function useOdometerGuard(bikeId: string) {
  const { t } = useT();
  const readings = useReadings(bikeId || null);
  const [meterReplaced, setMeterReplaced] = useState(false);
  const [jumpConfirmedFor, setJumpConfirmedFor] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [lowerSeen, setLowerSeen] = useState(false);

  const validate = (km: number, date: string): boolean => {
    const key = `${km}@${date}`;
    const res = checkOdometer(readings ?? [], km, date, { meterReplaced, jumpConfirmed: jumpConfirmedFor === key });
    if (res.ok) {
      setMessage(null);
      return true;
    }
    if (res.reason === "LOWER_THAN_LAST") {
      setLowerSeen(true);
      setMessage(t("log.lowerThanLast", { n: formatNumber(res.lastKm) }));
    }
    else {
      setMessage(t("log.implausibleJump", { n: formatNumber(res.kmPerDay) }));
      setJumpConfirmedFor(key);
    }
    return false;
  };
  return { readings, meterReplaced, setMeterReplaced, message, validate, showMeterReset: lowerSeen };
}

const kmString = z.string().regex(/^\d{1,7}$/, "invalid");
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid").refine((d) => d <= todayIso(), "invalid");
const rupees = z.string().refine((v) => v === "" || rupeesToPaise(v) != null, "invalid");

const serviceSchema = z.object({ doneOn: dateString, km: kmString, garageName: z.string().max(80), notes: z.string().max(500), total: rupees });
type ServiceForm = z.infer<typeof serviceSchema>;

export function ServiceLogScreen() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { bikes, bikeId, setBikeId, bike } = useBikeChoice();
  const guard = useOdometerGuard(bikeId);
  const preselect = params.get("item") as ItemCode | null;
  const [items, setItems] = useState<Partial<Record<ItemCode, string>>>(preselect && ITEM_CODES.includes(preselect) ? { [preselect]: "" } : {});
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useForm<ServiceForm>({ resolver: zodResolver(serviceSchema), defaultValues: { doneOn: todayIso(), km: "", garageName: "", notes: "", total: "" } });

  const itemSumPaise = sumPaise(Object.values(items).map((v) => rupeesToPaise(v ?? "") ?? 0));
  const itemCostsValid = Object.values(items).every((v) => !v || rupeesToPaise(v) != null);

  if (!bikes) return <Spinner />;
  if (!bikes.length) return <NoBikes />;

  const onSubmit = form.handleSubmit(async (v) => {
    const km = Number(v.km);
    if (!guard.validate(km, v.doneOn) || !itemCostsValid) return;
    setSaving(true);
    const billPhotoPath = photo ? await stagePhoto(photo.blob) : null;
    const lineItems = (Object.entries(items) as [ItemCode, string][]).map(([code, cost]) => ({ code, costPaise: rupeesToPaise(cost) ?? 0 }));
    const total = v.total ? rupeesToPaise(v.total)! : itemSumPaise;
    await logService({ bikeId, doneOn: v.doneOn, km, garageName: v.garageName || null, items: lineItems, totalCostPaise: total, notes: v.notes || null, billPhotoPath });
    router.replace(`/garage/bikes/view?id=${bikeId}`);
  });

  return (
    <>
      <PageHeader title={t("log.service")} back={bike ? `/garage/bikes/view?id=${bike.id}` : "/garage/log"} />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <BikePicker bikes={bikes} value={bikeId} onChange={setBikeId} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("log.date")} htmlFor="d" error={form.formState.errors.doneOn && t("log.invalidNumber")}>
            <DateInput id="d" max={todayIso()} {...form.register("doneOn")} />
          </Field>
          <Field label={t("log.km")} htmlFor="km" error={form.formState.errors.km && t("log.invalidNumber")}>
            <Input id="km" inputMode="numeric" {...form.register("km")} />
          </Field>
        </div>
        {guard.message && <Banner tone="warn">{guard.message}</Banner>}
        {guard.showMeterReset && <Checkbox checked={guard.meterReplaced} onChange={(e) => guard.setMeterReplaced(e.target.checked)} label={t("log.meterReplaced")} />}
        <Field label={`${t("log.garageName")} (${t("app.optional")})`} htmlFor="g">
          <Input id="g" maxLength={80} {...form.register("garageName")} />
        </Field>
        <div className="space-y-2">
          <span className="block font-mono text-[11px] uppercase tracking-widest text-foreground-muted">{t("log.itemsDone")}</span>
          <div className="flex flex-wrap gap-2">
            {ITEM_CODES.map((code) => {
              const on = code in items;
              return (
                <button
                  type="button"
                  key={code}
                  onClick={() =>
                    setItems((s) => {
                      const next = { ...s };
                      if (on) delete next[code];
                      else next[code] = "";
                      return next;
                    })
                  }
                  className={cn("rounded-full border px-3 py-1.5 text-xs", on ? "border-accent bg-accent/15 text-accent-light" : "border-border text-foreground-muted")}
                >
                  {t(`itemCodes.${code}`)}
                </button>
              );
            })}
          </div>
          {(Object.keys(items) as ItemCode[]).map((code) => (
            <div key={code} className="flex items-center gap-3">
              <span className="flex-1 truncate text-sm">{t(`itemCodes.${code}`)}</span>
              <Input
                className="h-11 w-32"
                inputMode="decimal"
                placeholder="₹"
                value={items[code]}
                onChange={(e) => setItems((s) => ({ ...s, [code]: e.target.value }))}
                aria-label={`${t("log.cost")} ${t(`itemCodes.${code}`)}`}
              />
            </div>
          ))}
        </div>
        <Field label={t("log.total")} htmlFor="total" hint={itemSumPaise ? `Σ ₹${formatNumber(itemSumPaise / 100)}` : undefined} error={form.formState.errors.total && t("log.invalidAmount")}>
          <Input id="total" inputMode="decimal" placeholder={itemSumPaise ? String(itemSumPaise / 100) : "0"} {...form.register("total")} />
        </Field>
        <Field label={`${t("log.notes")} (${t("app.optional")})`} htmlFor="n">
          <Textarea id="n" rows={2} maxLength={500} {...form.register("notes")} />
        </Field>
        <PhotoInput label={t("log.billPhoto")} value={photo} onChange={setPhoto} />
        <Button type="submit" className="w-full" disabled={saving || !itemCostsValid}>
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </form>
    </>
  );
}

const fuelSchema = z.object({
  filledOn: dateString,
  km: kmString,
  litres: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, "invalid").refine((v) => Number(v) > 0, "invalid"),
  amount: z.string().refine((v) => rupeesToPaise(v) != null, "invalid"),
  fullTank: z.boolean(),
});
type FuelForm = z.infer<typeof fuelSchema>;

export function FuelLogScreen() {
  const { t } = useT();
  const router = useRouter();
  const { bikes, bikeId, setBikeId, bike } = useBikeChoice();
  const guard = useOdometerGuard(bikeId);
  const [saving, setSaving] = useState(false);
  const form = useForm<FuelForm>({ resolver: zodResolver(fuelSchema), defaultValues: { filledOn: todayIso(), km: "", litres: "", amount: "", fullTank: true } });
  if (!bikes) return <Spinner />;
  if (!bikes.length) return <NoBikes />;
  const e = form.formState.errors;

  const onSubmit = form.handleSubmit(async (v) => {
    const km = Number(v.km);
    if (!guard.validate(km, v.filledOn)) return;
    setSaving(true);
    await logFuel({ bikeId, filledOn: v.filledOn, km, litres: Number(v.litres), amountPaise: rupeesToPaise(v.amount)!, fullTank: v.fullTank });
    router.replace(`/garage/bikes/view?id=${bikeId}`);
  });

  return (
    <>
      <PageHeader title={t("log.fuel")} back={bike ? `/garage/bikes/view?id=${bike.id}` : "/garage/log"} />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <BikePicker bikes={bikes} value={bikeId} onChange={setBikeId} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("log.date")} htmlFor="d" error={e.filledOn && t("log.invalidNumber")}>
            <DateInput id="d" max={todayIso()} {...form.register("filledOn")} />
          </Field>
          <Field label={t("log.km")} htmlFor="km" error={e.km && t("log.invalidNumber")}>
            <Input id="km" inputMode="numeric" {...form.register("km")} />
          </Field>
          <Field label={t("log.litres")} htmlFor="l" error={e.litres && t("log.invalidNumber")}>
            <Input id="l" inputMode="decimal" {...form.register("litres")} />
          </Field>
          <Field label={t("log.amount")} htmlFor="a" error={e.amount && t("log.invalidAmount")}>
            <Input id="a" inputMode="decimal" {...form.register("amount")} />
          </Field>
        </div>
        {guard.message && <Banner tone="warn">{guard.message}</Banner>}
        {guard.showMeterReset && <Checkbox checked={guard.meterReplaced} onChange={(ev) => guard.setMeterReplaced(ev.target.checked)} label={t("log.meterReplaced")} />}
        <Checkbox {...form.register("fullTank")} label={t("log.fullTank")} />
        <Button type="submit" className="w-full" disabled={saving}>
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </form>
    </>
  );
}

export function OdometerLogScreen() {
  const { t, formatDate } = useT();
  const router = useRouter();
  const { bikes, bikeId, setBikeId, bike } = useBikeChoice();
  const guard = useOdometerGuard(bikeId);
  const [km, setKm] = useState("");
  const [date, setDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  if (!bikes) return <Spinner />;
  if (!bikes.length) return <NoBikes />;
  const last = guard.readings?.length ? [...guard.readings].filter((r) => !r.deleted_at).sort((a, b) => (a.recorded_on === b.recorded_on ? a.km - b.km : a.recorded_on.localeCompare(b.recorded_on))).pop() : null;
  const valid = /^\d{1,7}$/.test(km) && date <= todayIso();

  return (
    <>
      <PageHeader title={t("log.odometer")} back={bike ? `/garage/bikes/view?id=${bike.id}` : "/garage/log"} />
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || !guard.validate(Number(km), date)) return;
          setSaving(true);
          await addOdometerReading(bikeId, Number(km), date, guard.meterReplaced && last != null && Number(km) < last.km);
          router.replace("/garage");
        }}
      >
        <BikePicker bikes={bikes} value={bikeId} onChange={setBikeId} />
        {last && (
          <p className="text-sm text-foreground-muted">
            {t("bikes.lastOdometer")}: <span className="font-mono text-foreground">{formatNumber(last.km)} km</span> · {formatDate(last.recorded_on)}
          </p>
        )}
        <Field label={t("log.km")} htmlFor="km">
          <Input id="km" inputMode="numeric" autoFocus value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} className="h-16 text-2xl font-bold" />
        </Field>
        <Field label={t("log.date")} htmlFor="d">
          <DateInput id="d" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {guard.message && <Banner tone="warn">{guard.message}</Banner>}
        {guard.showMeterReset && <Checkbox checked={guard.meterReplaced} onChange={(e) => guard.setMeterReplaced(e.target.checked)} label={t("log.meterReplaced")} />}
        <Button type="submit" className="w-full" disabled={saving || !valid}>
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </form>
    </>
  );
}

export function DocumentLogScreen() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { bikes, bikeId, setBikeId, bike } = useBikeChoice();
  const initialType = params.get("type") as DocType | null;
  const [docType, setDocType] = useState<DocType>(initialType && DOC_TYPES.includes(initialType) ? initialType : "insurance");
  const [expires, setExpires] = useState("");
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [saving, setSaving] = useState(false);
  const needsExpiry = docType === "insurance" || docType === "puc";

  useEffect(() => {
    if (!bikeId) return;
    getDb()
      .documents.where("bike_id")
      .equals(bikeId)
      .filter((d) => d.doc_type === docType && !d.deleted_at)
      .first()
      .then((d) => setExpires(d?.expires_on ?? ""));
  }, [bikeId, docType]);

  if (!bikes) return <Spinner />;
  if (!bikes.length) return <NoBikes />;
  const valid = !needsExpiry || /^\d{4}-\d{2}-\d{2}$/.test(expires);

  return (
    <>
      <PageHeader title={t("log.document")} back={bike ? `/garage/bikes/view?id=${bike.id}` : "/garage/log"} />
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setSaving(true);
          const photoPath = photo ? await stagePhoto(photo.blob) : null;
          await saveDocument({ bikeId, docType, expiresOn: expires || null, photoPath });
          router.replace("/garage");
        }}
      >
        <BikePicker bikes={bikes} value={bikeId} onChange={setBikeId} />
        <div className="grid grid-cols-2 gap-2">
          {DOC_TYPES.map((d) => (
            <button type="button" key={d} onClick={() => setDocType(d)} className={cn("h-12 rounded-sm border text-sm font-semibold", docType === d ? "border-accent bg-accent/10 text-accent" : "border-border bg-surface")}>
              {t(`docTypes.${d}`)}
            </button>
          ))}
        </div>
        <Field label={needsExpiry ? t("log.expiresOn") : `${t("log.expiresOn")} (${t("app.optional")})`} htmlFor="exp" error={!valid && expires !== "" ? t("app.required") : undefined}>
          <DateInput id="exp" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        <PhotoInput label={t("log.docPhoto")} value={photo} onChange={setPhoto} />
        <Button type="submit" className="w-full" disabled={saving || !valid}>
          {saving ? t("app.saving") : t("app.save")}
        </Button>
      </form>
    </>
  );
}
