import crypto from "crypto";

/** Zoho hosted checkout redirect URL (India). */
export function buildHostedCheckoutUrl(accessKey: string): string {
  const key = accessKey.trim();
  return `https://payments.zoho.in/hostedcheckout/${encodeURIComponent(key)}`;
}

export type HostedCheckoutRedirectParams = {
  payments_session_id: string;
  payment_session_status: string;
  payment_id?: string | null;
  payment_status?: string | null;
  amount?: string | null;
  mandate_id?: string | null;
  udf1?: string | null;
  udf2?: string | null;
  udf3?: string | null;
  udf4?: string | null;
  udf5?: string | null;
};

/** Message string for HMAC per Zoho hosted checkout redirect docs. */
export function buildHostedRedirectSignMessage(params: HostedCheckoutRedirectParams): string {
  const fields = [
    params.payments_session_id ?? "",
    params.payment_session_status ?? "",
    params.payment_id ?? "",
    params.payment_status ?? "",
    params.amount ?? "",
    params.mandate_id ?? "",
    params.udf1 ?? "",
    params.udf2 ?? "",
    params.udf3 ?? "",
    params.udf4 ?? "",
    params.udf5 ?? "",
  ];
  return fields.join(".");
}

export function verifyHostedRedirectSignature(
  params: HostedCheckoutRedirectParams,
  signature: string,
  signingKeys?: string[],
): boolean {
  const cleanSig = signature?.trim();
  if (!cleanSig) return false;

  const keys =
    signingKeys?.filter((k) => k?.trim()) ??
    [
      process.env.ZOHO_SIGNING_KEY,
      process.env.ZOHO_API_KEY,
      process.env.NEXT_PUBLIC_ZOHO_API_KEY,
    ].filter((k): k is string => Boolean(k?.trim()));

  if (keys.length === 0) return false;

  const message = buildHostedRedirectSignMessage(params);

  for (const key of keys) {
    const expectedHex = crypto.createHmac("sha256", key).update(message).digest("hex");
    try {
      const sigBuf = Buffer.from(cleanSig, "hex");
      const expBuf = Buffer.from(expectedHex, "hex");
      if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
        return true;
      }
    } catch {
      // not hex
    }
    if (cleanSig.toLowerCase() === expectedHex.toLowerCase()) {
      return true;
    }
  }

  return false;
}
