import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";
import { ZohoPaymentsClient } from "../client";
import { getZohoAccessToken, resetZohoTokenCache } from "../token";

describe("Zoho Payments Gateway Integration", () => {
  const testSecretKey = "670a49bc160096136dcf4aa0bbcf6302da9eb1cb9c1d07c4ecba8ff8134760a5";

  beforeEach(() => {
    resetZohoTokenCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Cryptographic HMAC Verification (ZohoPaymentsClient.verifySignature)", () => {
    it("successfully verifies authentic Zoho payment signature", () => {
      const paymentId = "pay_live_test_987654321";
      const validSignature = crypto
        .createHmac("sha256", testSecretKey)
        .update(paymentId)
        .digest("hex");

      const result = ZohoPaymentsClient.verifySignature(paymentId, validSignature, testSecretKey);
      expect(result).toBe(true);
    });

    it("fails closed when signature is forged or altered", () => {
      const paymentId = "pay_live_test_987654321";
      const forgedSignature = crypto
        .createHmac("sha256", "different_signing_key_abcdef")
        .update(paymentId)
        .digest("hex");

      const result = ZohoPaymentsClient.verifySignature(paymentId, forgedSignature, testSecretKey);
      expect(result).toBe(false);
    });

    it("fails closed when payment_id is tampered with", () => {
      const paymentId = "pay_live_test_987654321";
      const validSignature = crypto
        .createHmac("sha256", testSecretKey)
        .update(paymentId)
        .digest("hex");

      const tamperedPaymentId = "pay_live_test_123456789";
      const result = ZohoPaymentsClient.verifySignature(tamperedPaymentId, validSignature, testSecretKey);
      expect(result).toBe(false);
    });

    it("fails closed on missing or empty parameters", () => {
      expect(ZohoPaymentsClient.verifySignature("", "sig", testSecretKey)).toBe(false);
      expect(ZohoPaymentsClient.verifySignature("pay_123", "", testSecretKey)).toBe(false);
      expect(ZohoPaymentsClient.verifySignature("pay_123", "sig", "")).toBe(false);
    });

    it("fails closed when signature has invalid hex length", () => {
      expect(ZohoPaymentsClient.verifySignature("pay_123", "short_sig", testSecretKey)).toBe(false);
    });

    it("successfully verifies authentic Zoho checkout widget signature (payment_id|payment_session_id)", () => {
      const paymentId = "pay_live_test_987654321";
      const sessionId = "sess_live_123456789";
      const validWidgetSignature = crypto
        .createHmac("sha256", testSecretKey)
        .update(`${paymentId}|${sessionId}`)
        .digest("hex");

      const result = ZohoPaymentsClient.verifySignature(paymentId, validWidgetSignature, {
        signingKey: testSecretKey,
        sessionId,
      });
      expect(result).toBe(true);
    });

    it("successfully verifies authentic base64 signature", () => {
      const paymentId = "pay_live_test_987654321";
      const sessionId = "sess_live_123456789";
      const validBase64Signature = crypto
        .createHmac("sha256", testSecretKey)
        .update(`${paymentId}|${sessionId}`)
        .digest("base64");

      const result = ZohoPaymentsClient.verifySignature(paymentId, validBase64Signature, {
        signingKey: testSecretKey,
        sessionId,
      });
      expect(result).toBe(true);
    });
  });

  describe("Token Manager (getZohoAccessToken)", () => {
    it("throws descriptive error when credentials are not configured", async () => {
      const prevId = process.env.ZOHO_CLIENT_ID;
      const prevSecret = process.env.ZOHO_CLIENT_SECRET;
      const prevRefresh = process.env.ZOHO_REFRESH_TOKEN;

      delete process.env.ZOHO_CLIENT_ID;
      delete process.env.ZOHO_CLIENT_SECRET;
      delete process.env.ZOHO_REFRESH_TOKEN;

      await expect(getZohoAccessToken()).rejects.toThrow("Zoho credentials missing");

      process.env.ZOHO_CLIENT_ID = prevId;
      process.env.ZOHO_CLIENT_SECRET = prevSecret;
      process.env.ZOHO_REFRESH_TOKEN = prevRefresh;
    });

    it("refreshes access token and uses in-memory cache", async () => {
      process.env.ZOHO_CLIENT_ID = "test_client_id";
      process.env.ZOHO_CLIENT_SECRET = "test_client_secret";
      process.env.ZOHO_REFRESH_TOKEN = "test_refresh_token";

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            access_token: "mock_access_token_12345",
            expires_in: 3600,
            token_type: "Bearer",
          }),
      });
      global.fetch = mockFetch;

      const token1 = await getZohoAccessToken();
      expect(token1).toBe("mock_access_token_12345");
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // Second call within expiry should hit cache without new network call
      const token2 = await getZohoAccessToken();
      expect(token2).toBe("mock_access_token_12345");
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});
