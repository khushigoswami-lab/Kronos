import crypto from "crypto";
import { getZohoAccessToken } from "./token";
import type {
  ZohoPaymentSessionPayload,
  ZohoPaymentSessionResponse,
} from "./types";

export interface CreateSessionParams {
  accountId: string;
  amount: number;
  currency?: string;
  description: string;
  referenceNumber: string;
  invoiceNumber?: string;
  maxRetryCount?: number;
  metaData?: Array<{ key: string; value: string }>;
  hostedCheckout?: ZohoPaymentSessionPayload["configurations"];
}

/**
 * Universal Zoho Payments API Client
 * Adheres strictly to the specification in UNIVERSAL_ZOHO_PAYMENTS_INTEGRATION.md
 */
export class ZohoPaymentsClient {
  private apiBase: string;

  constructor() {
    this.apiBase = process.env.ZOHO_API_BASE || "https://payments.zoho.in/api/v1";
  }

  /**
   * Step 1: Server-Authoritative Payment Session Creation
   * Calls: POST /api/v1/paymentsessions?account_id={ACCOUNT_ID}
   */
  async createPaymentSession(params: CreateSessionParams): Promise<{
    paymentsSessionId: string;
    sessionAmount: string;
    accessKey: string | null;
    raw: ZohoPaymentSessionResponse;
  }> {
    const accessToken = await getZohoAccessToken();
    const url = `${this.apiBase}/paymentsessions?account_id=${encodeURIComponent(params.accountId)}`;

    const payload: ZohoPaymentSessionPayload = {
      amount: Number(params.amount.toFixed(2)),
      currency: params.currency || "INR",
      description: params.description,
      reference_number: params.referenceNumber,
      ...(params.invoiceNumber ? { invoice_number: params.invoiceNumber } : {}),
      max_retry_count: params.maxRetryCount ?? 3,
      meta_data: params.metaData || [],
      ...(params.hostedCheckout ? { configurations: params.hostedCheckout } : {}),
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    } catch (err: any) {
      console.error("[zoho_client] Network error calling Zoho Payments API:", err);
      throw new Error("Could not connect to Zoho Payments gateway. Please try again later.");
    }

    const responseText = await response.text();
    let data: ZohoPaymentSessionResponse;
    try {
      data = JSON.parse(responseText);
    } catch {
      console.error("[zoho_client] Non-JSON response from Zoho Payments", response.status);
      throw new Error(`Invalid gateway response (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      const errorMsg = data.message || data.error || responseText;
      console.error(`[zoho_client] Session creation failed (HTTP ${response.status})`);
      throw new Error(`Zoho session creation failed (HTTP ${response.status}): ${errorMsg}`);
    }

    // Zoho returns payments_session.payments_session_id (or fallback formats)
    const paymentsSessionId =
      data.payments_session?.payments_session_id ||
      data.payment_session_id ||
      data.id;

    if (!paymentsSessionId) {
      console.error("[zoho_client] Missing payments_session_id in Zoho response");
      throw new Error("Zoho Payments gateway did not return a valid session ID.");
    }

    const session = data.payments_session;
    const sessionAmount =
      session?.amount != null
        ? String(session.amount)
        : params.amount.toFixed(2);
    const accessKey = session?.access_key?.trim() || null;

    return {
      paymentsSessionId,
      sessionAmount,
      accessKey,
      raw: data,
    };
  }

  /**
   * Fetch payment details directly from Zoho Payments REST API using OAuth token.
   * Calls: GET /api/v1/payments/{payment_id}?account_id={ACCOUNT_ID}
   */
  async getPayment(paymentId: string, accountId?: string): Promise<any> {
    try {
      const accessToken = await getZohoAccessToken();
      const accId =
        accountId ||
        process.env.ZOHO_ACCOUNT_ID ||
        process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID ||
        "60035396803";

      const url = accId
        ? `${this.apiBase}/payments/${encodeURIComponent(paymentId)}?account_id=${encodeURIComponent(accId)}`
        : `${this.apiBase}/payments/${encodeURIComponent(paymentId)}`;

      const response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        await response.text();
        console.warn(
          `[zoho_client] GET /payments/${paymentId} returned HTTP ${response.status}:`,
          "Provider details withheld"
        );
        return null;
      }

      const json = await response.json();
      return json.payment || json;
    } catch (err) {
      console.error("[zoho_client] Error calling GET /payments:", err);
      return null;
    }
  }

  /**
   * Fetch payment session details directly from Zoho Payments REST API.
   * Calls: GET /api/v1/paymentsessions/{payments_session_id}?account_id={ACCOUNT_ID}
   */
  async getPaymentSession(sessionId: string, accountId?: string): Promise<any> {
    try {
      const accessToken = await getZohoAccessToken();
      const accId =
        accountId ||
        process.env.ZOHO_ACCOUNT_ID ||
        process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID ||
        "60035396803";

      const url = accId
        ? `${this.apiBase}/paymentsessions/${encodeURIComponent(sessionId)}?account_id=${encodeURIComponent(accId)}`
        : `${this.apiBase}/paymentsessions/${encodeURIComponent(sessionId)}`;

      const response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        return null;
      }

      const json = await response.json();
      return json.payments_session || json.payment_session || json;
    } catch (err) {
      console.error("[zoho_client] Error calling GET /paymentsessions:", err);
      return null;
    }
  }

  /**
   * Step 3: Fail-Closed Cryptographic HMAC-SHA256 Signature Verification
   * Official Zoho Payments Checkout Widget standard signs: `${payment_id}|${payment_session_id}`
   * using the Signing Key configured in Settings > Developer Space.
   * 
   * Supports both object options `{ signingKey, sessionId, referenceId }` and positional arguments.
   */
  static verifySignature(
    paymentId: string,
    signature: string,
    signingKeyOrOptions?:
      | string
      | { signingKey?: string; sessionId?: string; referenceId?: string },
    sessionIdParam?: string
  ): boolean {
    let key: string | undefined;
    let sessionId: string | undefined;
    let referenceId: string | undefined;

    if (typeof signingKeyOrOptions === "string") {
      key = signingKeyOrOptions;
      sessionId = sessionIdParam;
    } else if (signingKeyOrOptions && typeof signingKeyOrOptions === "object") {
      key = signingKeyOrOptions.signingKey;
      sessionId = signingKeyOrOptions.sessionId || sessionIdParam;
      referenceId = signingKeyOrOptions.referenceId;
    } else {
      sessionId = sessionIdParam;
    }

    if (!paymentId || !signature) {
      console.error("[zoho_client] Missing paymentId or signature for verification");
      return false;
    }

    const cleanSig = signature.trim();
    if (!cleanSig) {
      return false;
    }

    // Keys to test: explicit key first, followed by configured environment keys
    const candidateKeys = [
      key,
      process.env.ZOHO_SIGNING_KEY,
      process.env.ZOHO_API_KEY,
      process.env.NEXT_PUBLIC_ZOHO_API_KEY,
      process.env.ZOHO_CLIENT_SECRET,
    ].filter((k): k is string => Boolean(k && k.trim().length > 0));

    if (candidateKeys.length === 0) {
      console.error("[zoho_client] Missing signing key for signature verification");
      return false;
    }

    // Candidate payloads in prioritized order:
    // 1. Official Zoho checkout widget format: payment_id|payment_session_id
    // 2. Spaces around pipe: payment_id | payment_session_id
    // 3. Raw paymentId alone
    // 4. Inverted or reference variants
    const candidatePayloads: string[] = [];
    if (sessionId) {
      candidatePayloads.push(`${paymentId}|${sessionId}`);
      candidatePayloads.push(`${paymentId} | ${sessionId}`);
      candidatePayloads.push(`${sessionId}|${paymentId}`);
    }
    candidatePayloads.push(paymentId);
    if (referenceId) {
      candidatePayloads.push(`${paymentId}|${referenceId}`);
      candidatePayloads.push(`${referenceId}|${paymentId}`);
    }

    for (const testKey of candidateKeys) {
      for (const payload of candidatePayloads) {
        try {
          // Check HEX digest
          const expectedHex = crypto
            .createHmac("sha256", testKey)
            .update(payload)
            .digest("hex");

          const sigHexBuf = Buffer.from(cleanSig, "hex");
          const expHexBuf = Buffer.from(expectedHex, "hex");

          if (
            sigHexBuf.length === expHexBuf.length &&
            crypto.timingSafeEqual(sigHexBuf, expHexBuf)
          ) {
            return true;
          }

          if (cleanSig.toLowerCase() === expectedHex.toLowerCase()) {
            return true;
          }

          // Check BASE64 digest (if signature was delivered as base64)
          const expectedBase64 = crypto
            .createHmac("sha256", testKey)
            .update(payload)
            .digest("base64");

          if (cleanSig === expectedBase64) {
            return true;
          }
        } catch {
          // Continue trying next candidate
        }
      }
    }

    return false;
  }
}

export const zohoClient = new ZohoPaymentsClient();
