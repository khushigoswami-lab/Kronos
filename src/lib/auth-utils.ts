import bcrypt from "bcrypt";
import crypto from "crypto";

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hashedPassword: string
): Promise<boolean> {
  return bcrypt.compare(password, hashedPassword);
}

export function generateResetToken(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function isTokenExpired(expiresAt: Date | null): boolean {
  if (!expiresAt) return true;
  return new Date() > expiresAt;
}

export function generateRandomPassword(length: number = 12): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%";
  let password = "";
  for (let i = 0; i < length; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

export function generateAutoLoginToken(userId: string, email: string): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.BNI_ENCRYPTION_KEY || "kronos-auth-secret";
  const timestamp = Date.now().toString();
  const payload = `${userId}:${email.toLowerCase().trim()}:${timestamp}`;
  const hmac = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${Buffer.from(payload).toString("base64url")}.${hmac}`;
}

export function verifyAutoLoginToken(token: string, expectedEmail: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [encodedPayload, sig] = parts;
    if (!encodedPayload || !sig) return false;

    const payload = Buffer.from(encodedPayload, "base64url").toString("utf-8");
    const [userId, email, timestampStr] = payload.split(":");
    if (!userId || !email || !timestampStr) return false;

    if (email.toLowerCase().trim() !== expectedEmail.toLowerCase().trim()) return false;

    // Token valid for 15 minutes
    const timestamp = parseInt(timestampStr, 10);
    if (isNaN(timestamp) || Date.now() - timestamp > 15 * 60 * 1000) {
      return false;
    }

    const secret = process.env.NEXTAUTH_SECRET || process.env.BNI_ENCRYPTION_KEY || "kronos-auth-secret";
    const expectedHmac = crypto.createHmac("sha256", secret).update(payload).digest("hex");
    return sig === expectedHmac;
  } catch {
    return false;
  }
}

export function requireNextAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (
      process.env.NEXT_PHASE === "phase-production-build" ||
      process.env.npm_lifecycle_event === "build" ||
      process.env.CI
    ) {
      return "build-time-secret-placeholder";
    }
    throw new Error("NEXTAUTH_SECRET is required");
  }
  return secret;
}

