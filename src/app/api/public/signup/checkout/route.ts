import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signupSchema, memberBandUpperBound } from "@/lib/validations/signup";
import { reserveChapterSlugForCreate } from "@/lib/chapter-access";
import { hashPassword } from "@/lib/auth-utils";
import { seedDefaultRoles, seedDefaultSlides, type DefaultRoleSeed } from "@/lib/seedRoleDefaults";
import { selectDefaultRolesForSignup } from "@/lib/role-defaults.mjs";
import { sendAdminWelcomeEmail } from "@/lib/email";
import { randomBytes, randomUUID } from "node:crypto";
import { createOnboardingCapability } from "@/lib/billing/onboarding-capability";
import { commerceHash } from "@/lib/billing/purchase-service";
import { setOnboardingCookie } from "@/lib/billing/onboarding-session";

// POST /api/public/signup/checkout — provisions a new self-serve chapter
// + CHAPTER_ADMIN account. Named "checkout" for continuity with the
// locked design, but no payment happens here: the created user is
// INACTIVE until the (separate, not-yet-built) first-purchase flow
// activates it.
export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const adminEmail = data.adminEmail.toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: { email: adminEmail },
    });
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 400 }
      );
    }

    const generatedPassword = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(generatedPassword);
    const seatCeiling = memberBandUpperBound(data.memberBandId);
    const ltRoleCount = data.skipLtSetup ? 0 : (data.ltRoleCount ?? 0);
    const rolesToSeed = selectDefaultRolesForSignup({
      skipLtSetup: data.skipLtSetup,
      ltRoleCount,
    });
    const issued = await prisma.$transaction(async (tx) => {
      const slug = await reserveChapterSlugForCreate(tx, data.chapterName);

      const created = await tx.chapter.create({
        data: {
          name: data.chapterName,
          slug,
          meetingDay: data.meetingDay,
          seatCeiling,
          ltRoleCount,
          ltSetupSkippedAt: data.skipLtSetup ? new Date() : null,
          settings: { requireProfileOtp: true },
        },
      });

      if (rolesToSeed.length > 0) {
        await seedDefaultRoles(tx, created.id, {
          roles: rolesToSeed as DefaultRoleSeed[],
        });
      }
      await seedDefaultSlides(tx, created.id);

      const admin = await tx.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          role: "CHAPTER_ADMIN",
          chapterId: created.id,
          firstName: data.adminFirstName,
          lastName: data.adminLastName,
          status: "INACTIVE",
          activationPending: true,
          chapterAccesses: {
            create: { chapterId: created.id, kind: "PRIMARY" },
          },
        },
      });

      const capability = createOnboardingCapability({ id: randomUUID(), chapterId: created.id, customerEmail: adminEmail, purpose: "INITIAL_PURCHASE", acceptedPlanHash: commerceHash({ seatCeiling, ltRoleCount, chapterId: created.id }), now: new Date() });
      await tx.pendingOnboarding.create({ data: { ...capability.record, adminUserId: admin.id } });
      return { chapter: created, capability };
    });

    try {
      await sendAdminWelcomeEmail(
        adminEmail,
        data.adminFirstName,
        data.adminLastName,
        data.chapterName,
        generatedPassword
      );
    } catch {
      console.error("Welcome email delivery failed; use the password recovery process");
    }

    const response = NextResponse.json({ data: { chapterId: issued.chapter.id } }, { status: 201 });
    setOnboardingCookie(response, issued.capability.record.id, issued.capability.secret, issued.capability.record.expiresAt);
    return response;
  } catch (error: any) {
    console.error("Checkout error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
