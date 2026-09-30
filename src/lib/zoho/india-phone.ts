/** Normalize to 10-digit Indian mobile for Zoho hosted checkout (RBI / 3DS). */
export function normalizeIndiaPhoneForZoho(raw?: string | null): string | undefined {
  if (!raw?.trim()) return undefined;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length > 10) return digits.slice(-10);
  return undefined;
}
