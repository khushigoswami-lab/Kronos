import crypto from "crypto";
import { getZohoAccessToken } from "./token";
import type { ZohoPaymentSessionPayload, ZohoPaymentSessionResponse } from "./types";

export interface CreateSessionParams {
  accountId: string;
  amount: number;
  currency?: string;
  description: string;
  referenceNumber: string;
  maxRetryCount?: number;
  metaData?: Array<{ key: string; value: string }>;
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
    raw: ZohoPaymentSessionResponse;
  }> {
    const accessToken = await getZohoAccessToken();
    const url = `${this.apiBase}/paymentsessions?account_id=${encodeURIComponent(params.accountId)}`;

    const payload: ZohoPaymentSessionPayload = {
      amount: Number(params.amount.toFixed(2)),
      currency: params.currency || "INR",
      description: params.description,
      reference_number: params.referenceNumber,
      max_retry_count: params.maxRetryCount ?? 3,
      meta_data: params.metaData || [],
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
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
      console.error("[zoho_client] Non-JSON response from Zoho Payments:", responseText);
      throw new Error(`Invalid gateway response (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      const errorMsg = data.message || data.error || responseText;
      console.error(`[zoho_client] Session creation failed (HTTP ${response.status}):`, responseText);
      throw new Error(`Zoho session creation failed (HTTP ${response.status}): ${errorMsg}`);
    }

    // Zoho returns payments_session.payments_session_id (or fallback formats)
    const paymentsSessionId =
      data.payments_session?.payments_session_id ||
      data.payment_session_id ||
      data.id;

    if (!paymentsSessionId) {
      console.error("[zoho_client] Missing payments_session_id in Zoho response:", responseText);
      throw new Error("Zoho Payments gateway did not return a valid session ID.");
    }

    return {
      paymentsSessionId,
      raw: data,
    };
  }

  /**
   * Step 3: Fail-Closed Cryptographic HMAC-SHA256 Signature Verification
   * Verifies that the payment_id was signed by Zoho using ZOHO_SIGNING_KEY.
   */
  static verifySignature(
    paymentId: string,
    signature: string,
    signingKey?: string
  ): boolean {
    const key = signingKey || process.env.ZOHO_SIGNING_KEY;
    if (!key || !paymentId || !signature) {
      console.error("[zoho_client] Missing parameters for signature verification");
      return false;
    }

    try {
      const expectedSignature = crypto
        .createHmac("sha256", key)
        .update(paymentId)
        .digest("hex");

      const sigBuf = Buffer.from(signature, "hex");
      const expBuf = Buffer.from(expectedSignature, "hex");

      if (sigBuf.length !== expBuf.length) {
        return false;
      }

      return crypto.timingSafeEqual(sigBuf, expBuf);
    } catch (err) {
      console.error("[zoho_client] Error computing signature:", err);
      return false;
    }
  }
}

export const zohoClient = new ZohoPaymentsClient();
