import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth-utils";
import { signupSchema } from "@/lib/validations/signup";
import { parseChapterProvisioningCommand } from "@/lib/roles/chapter-provisioning-contract";
import { ChapterProvisioningError, provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { derivePendingOnboardingSecret } from "@/lib/billing/onboarding-attempt";
import { readOnboardingAttemptAuthority, OnboardingAttemptSessionError } from "@/lib/billing/onboarding-attempt-session";
import { setOnboardingCookie } from "@/lib/billing/onboarding-session";

function errorResponse(error: unknown) {
  if (error instanceof OnboardingAttemptSessionError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: { "cache-control": "no-store" } });
  if (error instanceof ChapterProvisioningError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { "cache-control": "no-store" } });
  return NextResponse.json({ error: "Signup checkout could not be created. Retry the same request." }, { status: 500, headers: { "cache-control": "no-store" } });
}

/** Creates or replays exactly one attempt-bound chapter/admin/pending-purchase handoff. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success || !body || typeof body !== "object" || typeof (body as { creationRequestId?: unknown }).creationRequestId !== "string") {
      return NextResponse.json({ error: "Validation error", details: parsed.success ? undefined : parsed.error.flatten() }, { status: 400, headers: { "cache-control": "no-store" } });
    }
    const signup = parsed.data;
    const authority = await readOnboardingAttemptAuthority(request);
    const command = parseChapterProvisioningCommand({
      creationRequestId: (body as { creationRequestId: string }).creationRequestId,
      input: { name: signup.chapterName, memberBandId: signup.memberBandId, meetingDay: signup.meetingDay, settings: { requireProfileOtp: true } },
      signup: { memberBandId: signup.memberBandId, chapterName: signup.chapterName, adminEmail: signup.adminEmail.toLowerCase(), meetingDay: signup.meetingDay, skipLtSetup: signup.skipLtSetup, ...(signup.skipLtSetup ? {} : { ltRoleCount: signup.ltRoleCount }), adminFirstName: signup.adminFirstName, adminLastName: signup.adminLastName },
    });
    const outcome = await provisionChapterOnce({
      prisma,
      command,
      authority,
      initializer: async ({ tx, chapterId, command: accepted, authority: acceptedAuthority, onboardingAttemptExpiresAt }) => {
        if (!signup.password) throw new ChapterProvisioningError("Choose a password for the initial administrator.", 400);
        const existing = await tx.user.findUnique({ where: { email: signup.adminEmail.toLowerCase() }, select: { id: true } });
        if (existing) throw new ChapterProvisioningError("An account with this email already exists.", 409);
        const admin = await tx.user.create({ data: {
          email: signup.adminEmail.toLowerCase(), passwordHash: await hashPassword(signup.password), role: "CHAPTER_ADMIN", chapterId,
          firstName: signup.adminFirstName, lastName: signup.adminLastName, status: "INACTIVE", activationPending: true,
          chapterAccesses: { create: { chapterId, kind: "PRIMARY" } },
        } });
        const pendingId = randomUUID();
        const secret = derivePendingOnboardingSecret(acceptedAuthority, pendingId);
        await tx.pendingOnboarding.create({ data: {
          id: pendingId, chapterId, adminUserId: admin.id, customerEmail: admin.email, purpose: "INITIAL_PURCHASE",
          acceptedPlanHash: accepted.requestHash, capabilityHash: createHash("sha256").update(secret).digest("hex"), expiresAt: onboardingAttemptExpiresAt,
        } });
        return { kind: "ONBOARDING_ADMIN", recipientUserId: admin.id };
      },
    });
    const pendingId = outcome.result.pendingOnboardingId;
    if (!pendingId) throw new ChapterProvisioningError("Onboarding receipt is incomplete.", 409);
    const pending = await prisma.pendingOnboarding.findUnique({ where: { id: pendingId }, include: { adminUser: true } });
    const secret = derivePendingOnboardingSecret(authority, pendingId);
    const expectedHash = createHash("sha256").update(secret).digest("hex");
    if (!pending || pending.chapterId !== outcome.result.chapterId || pending.acceptedPlanHash !== command.requestHash || pending.capabilityHash !== expectedHash || pending.expiresAt <= new Date() || pending.adminUserId !== pending.adminUser.id) throw new ChapterProvisioningError("Onboarding handoff is unavailable.", 409);
    if (pending.status === "COMPLETED") return NextResponse.json({ data: { chapterId: pending.chapterId, completed: true } }, { headers: { "cache-control": "no-store" } });
    if (pending.status !== "PENDING" || pending.adminUser.status !== "INACTIVE" || !pending.adminUser.activationPending) throw new ChapterProvisioningError("Onboarding handoff is unavailable.", 409);
    const response = NextResponse.json({ data: { chapterId: pending.chapterId, completed: false } }, { status: outcome.state === "CREATED" ? 201 : 200, headers: { "cache-control": "no-store" } });
    setOnboardingCookie(response, pending.id, secret, pending.expiresAt);
    return response;
  } catch (error) { return errorResponse(error); }
}
