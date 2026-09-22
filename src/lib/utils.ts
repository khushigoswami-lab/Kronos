import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getInitials(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

export function formatDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatMonth(month: string): string {
  const [year, monthNum] = month.split("-");
  const date = new Date(parseInt(year), parseInt(monthNum) - 1);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long" });
}

export function formatCurrency(value: number, currency: string = "USD"): string {
  const code = (currency || "USD").toUpperCase();
  const locale =
    code === "INR"
      ? "en-IN"
      : code === "GBP"
        ? "en-GB"
        : code === "EUR"
          ? "en-IE"
          : "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${code} ${Number(value || 0).toLocaleString(locale)}`;
  }
}

export function formatPercentage(value: number): string {
  return `${value.toFixed(1)}%`;
}

/** Normalize name casing + title spacing for display.
 * See tests/unit/title-case-name.test.mjs for the full spec.
 * Preserves author spelling — only casing/whitespace/title-punctuation is touched. */
export { titleCaseName } from "./utils/title-case-name.mjs";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
