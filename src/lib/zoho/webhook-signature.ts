import { createHmac, timingSafeEqual } from "node:crypto";

/** Zoho documents milliseconds in t and signs t + '.' + the unmodified body. */
export function verifyWebhookSignature(raw: string | Buffer, header: string | null, key: string | undefined, now = Date.now()): { valid: true } | { valid: false; status: 400 | 401 } {
  if (!key || !header) return { valid: false, status: 401 };
  const fields = header.split(",").map(v => v.trim().split("="));
  if (fields.length !== 2 || fields.filter(([k]) => k === "t").length !== 1 || fields.filter(([k]) => k === "v").length !== 1) return { valid: false, status: 400 };
  const t = fields.find(([k]) => k === "t")?.[1]?.trim() ?? "";
  const v = fields.find(([k]) => k === "v")?.[1]?.trim() ?? "";
  if (!/^\d{13}$/.test(t) || Math.abs(now - Number(t)) > 300_000) return { valid: false, status: 400 };
  if (!/^[a-f\d]{64}$/i.test(v)) return { valid: false, status: 401 };
  const expected = createHmac("sha256", key).update(`${t}.`).update(raw).digest();
  return timingSafeEqual(Buffer.from(v, "hex"), expected) ? { valid: true } : { valid: false, status: 401 };
}
