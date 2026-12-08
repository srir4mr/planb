"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, X } from "lucide-react";
import { useT } from "@/lib/garage/i18n/use-t";
import { usePlan } from "@/components/garage/hooks";
import { canAddPhoto } from "@/lib/garage/domain/limits";
import { countStoredPhotos } from "@/lib/garage/data/actions";

export interface PickedPhoto {
  blob: Blob;
  previewUrl: string;
}

/** Camera/gallery picker: JPEG, ≤1600 px long edge, ≤2 MB. Gated by the photo limit (SPEC 4.3 #2). */
export function PhotoInput({ label, value, onChange }: { label: string; value: PickedPhoto | null; onChange: (p: PickedPhoto | null) => void }) {
  const { t } = useT();
  const plan = usePlan();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    const stored = await countStoredPhotos();
    if (!canAddPhoto(plan.tier, stored, plan.paywallEnabled)) {
      router.push("/garage/upgrade?reason=photos");
      return;
    }
    ref.current?.click();
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const { default: imageCompression } = await import("browser-image-compression");
      const blob = await imageCompression(file, { maxWidthOrHeight: 1600, maxSizeMB: 1.9, fileType: "image/jpeg", initialQuality: 0.8, useWebWorker: true });
      onChange({ blob, previewUrl: URL.createObjectURL(blob) });
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <div className="space-y-1.5">
      <span className="block font-mono text-[11px] uppercase tracking-widest text-foreground-muted">
        {label} <span className="normal-case tracking-normal">({t("app.optional")})</span>
      </span>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {value ? (
        <div className="flex items-center gap-3 rounded-sm border border-border bg-surface p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value.previewUrl} alt="" className="h-14 w-14 rounded-sm object-cover" />
          <span className="flex flex-1 items-center gap-1 text-sm text-success">
            <Check className="h-4 w-4" /> {t("log.photoAdded")}
          </span>
          <button type="button" onClick={() => onChange(null)} aria-label={t("app.delete")} className="p-2 text-foreground-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={pick} disabled={busy} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-sm border border-dashed border-border text-sm text-foreground-muted hover:border-accent hover:text-accent disabled:opacity-50">
          <Camera className="h-4 w-4" /> {busy ? t("app.saving") : t("log.addPhoto")}
        </button>
      )}
    </div>
  );
}
