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
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(value);
}

export function formatPercentage(value: number): string {
  return `${value.toFixed(1)}%`;
}

const KEEP_UPPER = new Set(["CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);

/** Normalize name casing: "ANKUSH DHARIKAR" → "Ankush Dharikar", preserves Dr./CA/CS */
export function titleCaseName(text: string): string {
  if (!text) return text;
  return text.split(/\s+/).map((w) => {
    const stripped = w.replace(/\.$/, "");
    if (KEEP_UPPER.has(stripped.toUpperCase())) return stripped.toUpperCase() + (w.endsWith(".") ? "." : "");
    if (["Dr.", "DR.", "dr.", "Dr", "DR"].includes(w)) return "Dr.";
    if (w.length === 1) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(" ");
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
