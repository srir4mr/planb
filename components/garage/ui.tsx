"use client";

import Link from "next/link";
import { forwardRef, type ReactNode } from "react";
import { ChevronLeft, CloudOff, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/garage/i18n/use-t";
import { useGarageApp } from "@/components/garage/garage-app";
import type { ItemStatus } from "@/lib/garage/domain/reminders";

export function PageHeader({ title, back, action }: { title: string; back?: string; action?: ReactNode }) {
  const { t } = useT();
  return (
    <header className="sticky top-0 z-30 -mx-4 mb-4 flex h-14 items-center gap-2 border-b border-border-hair bg-background/90 px-4 backdrop-blur-xl">
      {back && (
        <Link href={back} aria-label={t("app.back")} className="-ml-2 flex h-10 w-10 items-center justify-center text-foreground-muted hover:text-foreground">
          <ChevronLeft className="h-5 w-5" />
        </Link>
      )}
      <h1 className="flex-1 truncate font-display text-lg font-bold uppercase tracking-tight">{title}</h1>
      <SyncBadge />
      {action}
    </header>
  );
}

export function SyncBadge() {
  const { t } = useT();
  const { online, syncState, user } = useGarageApp();
  if (!user) return null;
  if (!online || syncState === "offline")
    return (
      <span className="flex items-center gap-1 rounded-full border border-border px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-warning" title={t("app.offline")}>
        <CloudOff className="h-3 w-3" /> offline
      </span>
    );
  if (syncState === "syncing") return <Loader2 className="h-4 w-4 animate-spin text-foreground-muted" aria-label={t("app.syncing")} />;
  if (syncState === "error") return <RefreshCw className="h-4 w-4 text-danger" aria-label={t("app.syncFailed")} />;
  return null;
}

const CHIP: Record<ItemStatus, string> = {
  OK: "border-success/40 bg-success/10 text-success",
  DUE_SOON: "border-warning/40 bg-warning/10 text-warning",
  DUE: "border-accent/50 bg-accent/15 text-accent-light",
  OVERDUE: "border-racing-light/50 bg-racing/20 text-racing-light",
};

export function StatusChip({ status }: { status: ItemStatus }) {
  const { t } = useT();
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider", CHIP[status])}>
      {t(`status.${status}`)}
    </span>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-md border border-border bg-surface p-4", className)}>{children}</div>;
}

export function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor?: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block font-mono text-[11px] uppercase tracking-widest text-foreground-muted">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-foreground-muted">{hint}</p>}
      {error && <p className="text-xs text-racing-light">{error}</p>}
    </div>
  );
}

export const Checkbox = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }>(
  ({ label, className, ...props }, ref) => (
    <label className={cn("flex cursor-pointer items-start gap-3 text-sm leading-snug", className)}>
      <input ref={ref} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#C96A2E]" {...props} />
      <span>{label}</span>
    </label>
  )
);
Checkbox.displayName = "Checkbox";

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-foreground-muted">
      <Loader2 className="h-6 w-6 animate-spin" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function Banner({ tone = "info", children, className }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode; className?: string }) {
  const tones = {
    info: "border-border bg-surface-elevated text-foreground",
    warn: "border-warning/40 bg-warning/10 text-foreground",
    error: "border-racing-light/40 bg-racing/15 text-foreground",
    success: "border-success/40 bg-success/10 text-foreground",
  };
  return <div className={cn("rounded-md border p-3 text-sm leading-relaxed", tones[tone], className)}>{children}</div>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border px-6 py-12 text-center">
      <h2 className="font-display text-xl font-bold uppercase tracking-tight">{title}</h2>
      <p className="max-w-xs text-sm text-foreground-muted">{body}</p>
      {action}
    </div>
  );
}

/** Native date input sized to match the site's Input. */
export const DateInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    type="date"
    className={cn("flex h-[52px] w-full rounded-sm border border-border bg-surface px-4 text-sm text-foreground [color-scheme:dark] focus:border-accent focus:outline-none", className)}
    {...props}
  />
));
DateInput.displayName = "DateInput";
