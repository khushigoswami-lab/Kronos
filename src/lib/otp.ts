import { randomInt, createHash } from "crypto";
import prisma from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/email";

const OTP_EXPIRY_MINUTES = 10;
const MAX_OTPS_PER_HOUR = 3;

export function generateOtp(): string {
  const code = randomInt(100000, 999999);
  return code.toString();
}

export function hashOtp(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export async function sendOtp(
  memberId: string,
  email: string,
  memberName: string
): Promise<void> {
  // Rate limit: max 3 OTPs per member per hour
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await prisma.profileOtp.count({
    where: {
      memberId,
      createdAt: { gte: oneHourAgo },
    },
  });

  if (recentCount >= MAX_OTPS_PER_HOUR) {
    throw new Error(
      "Too many verification codes requested. Please try again later."
    );
  }

  const code = generateOtp();
  const codeHash = hashOtp(code);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await prisma.profileOtp.create({
    data: {
      memberId,
      codeHash,
      expiresAt,
      email,
    },
  });

  await sendOtpEmail(email, code, memberName);
}

/**
 * Check if OTP is valid without marking it as used.
 * Used for the pre-check verify endpoint.
 */
export async function checkOtp(
  memberId: string,
  code: string
): Promise<boolean> {
  // Testing escape hatch — see verifyOtp for full docs.
  if (process.env.BYPASS_PROFILE_OTP === "true") {
    console.warn("[otp.bypass] Verification bypassed (BYPASS_PROFILE_OTP=true)", { memberId });
    return true;
  }

  const codeHash = hashOtp(code);

  const otp = await prisma.profileOtp.findFirst({
    where: {
      memberId,
      codeHash,
      verified: false,
      expiresAt: { gt: new Date() },
    },
  });

  return !!otp;
}

/**
 * Verify OTP and mark as used. Called during actual form submission.
 */
export async function verifyOtp(
  memberId: string,
  code: string
): Promise<boolean> {
  // Testing escape hatch: when BYPASS_PROFILE_OTP=true, every OTP check
  // succeeds without consulting the database. Lets us smoke test the public
  // profile form (autosave + media uploads) end-to-end without burning a
  // real emailed OTP every session. Default behaviour with the env var
  // unset is unchanged. Loud console.warn so the bypass shows up in logs.
  if (process.env.BYPASS_PROFILE_OTP === "true") {
    console.warn("[otp.bypass] Verification bypassed (BYPASS_PROFILE_OTP=true)", { memberId });
    return true;
  }

  const codeHash = hashOtp(code);

  const otp = await prisma.profileOtp.findFirst({
    where: {
      memberId,
      codeHash,
      verified: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) {
    return false;
  }

  await prisma.profileOtp.update({
    where: { id: otp.id },
    data: { verified: true },
  });

  return true;
}
