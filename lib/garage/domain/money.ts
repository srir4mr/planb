/** Money is stored as integer paise. */

/** Parse a rupee amount typed by a user ("1,250.50", "₹999") into paise. Returns null if invalid. */
export function rupeesToPaise(input: string | number): number | null {
  const raw = typeof input === "number" ? String(input) : input.replace(/[₹,\s]/g, "");
  if (raw === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, frac = ""] = raw.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** ₹1,23,456 (en-IN grouping). Drops paise when zero. */
export function formatInr(paise: number, locale: "en" | "ta" = "en"): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat(locale === "ta" ? "ta-IN" : "en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function sumPaise(values: number[]): number {
  return values.reduce((s, v) => s + v, 0);
}
