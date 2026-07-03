import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function currency(value: number) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0
  }).format(value);
}

export function displayTime(value: string) {
  return new Date(value).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function todayRangeIstanbul(offsetDays = 0) {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  now.setUTCDate(now.getUTCDate() + offsetDays);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const startUtc = Date.UTC(y, m, d, 0, 0, 0, 0);
  const endUtc = startUtc + 24 * 60 * 60 * 1000;
  return {
    startIso: new Date(startUtc - 3 * 60 * 60 * 1000).toISOString(),
    endIso: new Date(endUtc - 3 * 60 * 60 * 1000).toISOString(),
    date: `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    label: new Date(startUtc).toLocaleDateString("tr-TR", {
      timeZone: "UTC",
      day: "2-digit",
      month: "long",
      year: "numeric"
    })
  };
}
