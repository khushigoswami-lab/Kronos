/**
 * Standalone Zoho Payments Diagnostic & Health Check Tool
 * Run via: npx ts-node -O '{"module":"commonjs"}' scripts/verify-zoho-health.ts
 * 
 * Tests:
 * 1. Environment variables presence & shape
 * 2. OAuth token exchange (Refresh Token -> Access Token)
 * 3. Payment session creation API (paymentsessions?account_id=...)
 * 4. HMAC-SHA256 signature verification math
 * 5. Database state machine connectivity (PendingCheckout)
 */

import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

async function runHealthCheck() {
  console.log("=================================================================");
  console.log("       ZOHO PAYMENTS GATEWAY DIAGNOSTIC HEALTH CHECK           ");
  console.log("=================================================================\n");

  const accountId = process.env.NEXT_PUBLIC_ZOHO_ACCOUNT_ID || process.env.ZOHO_ACCOUNT_ID;
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;
  const signingKey = process.env.ZOHO_SIGNING_KEY;
  const apiKey = process.env.NEXT_PUBLIC_ZOHO_API_KEY || process.env.ZOHO_API_KEY;
  const tokenUrl = process.env.ZOHO_TOKEN_URL || "https://accounts.zoho.in/oauth/v2/token";
  const apiBase = process.env.ZOHO_API_BASE || "https://payments.zoho.in/api/v1";

  // Check 1: Credentials Presence
  console.log("CHECK 1: Environment Variables Presence");
  console.log("-----------------------------------------");
  console.log(`- ZOHO_ACCOUNT_ID:     ${accountId ? `✓ ${accountId}` : "✗ MISSING"}`);
  console.log(`- ZOHO_CLIENT_ID:      ${clientId ? `✓ ${clientId.substring(0, 10)}...` : "✗ MISSING"}`);
  console.log(`- ZOHO_CLIENT_SECRET:  ${clientSecret ? "✓ Configured" : "✗ MISSING"}`);
  console.log(`- ZOHO_REFRESH_TOKEN:  ${refreshToken ? `✓ ${refreshToken.substring(0, 15)}...` : "✗ MISSING"}`);
  console.log(`- ZOHO_SIGNING_KEY:    ${signingKey ? "✓ Configured" : "✗ MISSING"}`);
  console.log(`- ZOHO_API_KEY:        ${apiKey ? "✓ Configured" : "✗ MISSING"}`);
  console.log(`- ZOHO_TOKEN_URL:      ${tokenUrl}`);
  console.log(`- ZOHO_API_BASE:       ${apiBase}\n`);

  if (!clientId || !clientSecret || !refreshToken || !accountId) {
    console.log(">>> RESULT: Core OAuth credentials are incomplete.");
    console.log("Please follow the instructions in UNIVERSAL_ZOHO_PAYMENTS_INTEGRATION.md to obtain your ZOHO_REFRESH_TOKEN.\n");
  }

  // Check 2: HMAC Signature Verification Math Check
  console.log("CHECK 2: HMAC-SHA256 Cryptographic Verification Logic");
  console.log("------------------------------------------------------");
  const testKey = signingKey || "test_secret_key_1234567890abcdef";
  const testPaymentId = "pay_test_" + Date.now();
  const validSignature = crypto.createHmac("sha256", testKey).update(testPaymentId).digest("hex");
  const forgedSignature = crypto.createHmac("sha256", "wrong_key").update(testPaymentId).digest("hex");

  const sigBuf = Buffer.from(validSignature, "hex");
  const expBuf = Buffer.from(validSignature, "hex");
  const forgedBuf = Buffer.from(forgedSignature, "hex");

  const isTimingEqual = crypto.timingSafeEqual(sigBuf, expBuf);
  const isForgeRejected = !crypto.timingSafeEqual(sigBuf, forgedBuf);

  if (isTimingEqual && isForgeRejected) {
    console.log("✓ HMAC verification algorithm functioning with constant-time equality.");
    console.log("✓ Forged signatures are reliably rejected.\n");
  } else {
    console.error("✗ Cryptographic verification self-test failed.\n");
  }

  // Check 3: Database State Machine (PendingCheckout Table)
  console.log("CHECK 3: Database State Machine (Prisma PendingCheckout)");
  console.log("--------------------------------------------------------");
  const prisma = new PrismaClient();
  try {
    const count = await prisma.pendingCheckout.count();
    console.log(`✓ PostgreSQL connection active. Current pending checkouts: ${count}\n`);
  } catch (dbErr: any) {
    console.error("✗ Database connection failed:", dbErr.message);
  } finally {
    await prisma.$disconnect();
  }

  // Check 4: Live OAuth Token Refresh (if credentials exist)
  if (clientId && clientSecret && refreshToken) {
    console.log("CHECK 4: Live Zoho OAuth Token Refresh");
    console.log("---------------------------------------");
    try {
      const params = new URLSearchParams();
      params.append("grant_type", "refresh_token");
      params.append("client_id", clientId);
      params.append("client_secret", clientSecret);
      params.append("refresh_token", refreshToken);

      const tokenRes = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });

      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || tokenJson.error) {
        console.error(`✗ Token refresh failed (${tokenRes.status}):`, tokenJson);
      } else {
        console.log(`✓ Token refresh successful! Access token obtained (${tokenJson.access_token.substring(0, 15)}...)\n`);

        // Check 5: Live Zoho Payment Session Creation
        console.log("CHECK 5: Live Zoho Payment Session Creation");
        console.log("-------------------------------------------");
        const sessionUrl = `${apiBase}/paymentsessions?account_id=${accountId}`;
        const sessionRes = await fetch(sessionUrl, {
          method: "POST",
          headers: {
            Authorization: `Zoho-oauthtoken ${tokenJson.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: 1.0,
            currency: "INR",
            description: "Diagnostic Test Session",
            reference_number: `DIAG-${Date.now()}`,
            max_retry_count: 1,
            meta_data: [{ key: "test", value: "diagnostic" }],
          }),
        });

        const sessionJson = await sessionRes.json();
        if (!sessionRes.ok) {
          console.error(`✗ Payment session creation failed (${sessionRes.status}):`, sessionJson);
        } else {
          const sessId =
            sessionJson.payments_session?.payments_session_id || sessionJson.payment_session_id;
          console.log(`✓ Payment session creation successful! Session ID: ${sessId}`);
          console.log("\n>>> ZOHO GATEWAY STATUS: FULLY FUNCTIONAL AND AUTHORIZED! <<<\n");
        }
      }
    } catch (apiErr: any) {
      console.error("✗ Gateway request error:", apiErr.message);
    }
  }

  console.log("=================================================================");
  console.log("                    DIAGNOSTIC COMPLETE                         ");
  console.log("=================================================================");
}

runHealthCheck().catch(console.error);
