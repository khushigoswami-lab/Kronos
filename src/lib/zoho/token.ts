import type { ZohoTokenResponse } from "./types";

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: TokenCache | null = null;

/**
 * Universal Zoho OAuth Token Refresher
 * Exchanges a long-lived Refresh Token for a short-lived (1-hour) Access Token.
 * Implements in-memory caching with a 5-minute pre-expiration buffer.
 */
export async function getZohoAccessToken(): Promise<string> {
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;
  const tokenUrl = process.env.ZOHO_TOKEN_URL || "https://accounts.zoho.in/oauth/v2/token";

  if (!clientId || !clientSecret || !refreshToken) {
    const missing = [];
    if (!clientId) missing.push("ZOHO_CLIENT_ID");
    if (!clientSecret) missing.push("ZOHO_CLIENT_SECRET");
    if (!refreshToken) missing.push("ZOHO_REFRESH_TOKEN");
    throw new Error(
      `Zoho credentials missing in environment variables: ${missing.join(", ")}. Please configure them before initiating payments.`
    );
  }

  // Return cached token if still valid (with 5 min / 300,000 ms safety buffer)
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt - now > 300000) {
    return cachedToken.accessToken;
  }

  const params = new URLSearchParams();
  params.append("grant_type", "refresh_token");
  params.append("client_id", clientId);
  params.append("client_secret", clientSecret);
  params.append("refresh_token", refreshToken);

  let response: Response;
  try {
    response = await fetch(tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });
  } catch (err: any) {
    console.error("[zoho_token] Network error connecting to Zoho OAuth:", err);
    throw new Error("Could not connect to Zoho OAuth server. Check internet connectivity.");
  }

  const responseText = await response.text();
  let data: ZohoTokenResponse;
  try {
    data = JSON.parse(responseText);
  } catch {
    console.error("[zoho_token] Non-JSON response from Zoho OAuth:", responseText);
    throw new Error(`Invalid response from Zoho OAuth server (HTTP ${response.status}).`);
  }

  if (!response.ok || data.error || !data.access_token) {
    const errReason = data.error || `HTTP ${response.status}`;
    console.error(`[zoho_token] Token refresh failed (${errReason}):`, responseText);
    throw new Error(`Zoho token refresh failed: ${errReason}. Ensure your ZOHO_REFRESH_TOKEN is active and authorized.`);
  }

  const expiresInSec = data.expires_in || 3600;
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: now + expiresInSec * 1000,
  };

  return cachedToken.accessToken;
}

/**
 * Resets token cache (useful for testing or error recovery)
 */
export function resetZohoTokenCache(): void {
  cachedToken = null;
}
