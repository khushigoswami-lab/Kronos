import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signupSchema, memberBandUpperBound } from "@/lib/validations/signup";
import { slugify } from "@/lib/utils";
import { hashPassword, generateRandomPassword } from "@/lib/auth-utils";
import { seedDefaultRoles, seedDefaultSlides, type DefaultRoleSeed } from "@/lib/seedRoleDefaults";
import { selectDefaultRolesForSignup } from "@/lib/role-defaults.mjs";
import { sendAdminWelcomeEmail } from "@/lib/email";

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

    let slug = slugify(data.chapterName);
    const existingChapter = await prisma.chapter.findUnique({ where: { slug } });
    if (existingChapter) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const generatedPassword = generateRandomPassword(16);
    const passwordHash = await hashPassword(generatedPassword);
    const seatCeiling = memberBandUpperBound(data.memberBandId);
    const ltRoleCount = data.skipLtSetup ? 0 : (data.ltRoleCount ?? 0);
    const rolesToSeed = selectDefaultRolesForSignup({
      skipLtSetup: data.skipLtSetup,
      ltRoleCount,
    });
    const chapter = await prisma.$transaction(async (tx) => {
      const created = await tx.chapter.create({
        data: {
          name: data.chapterName,
          slug,
          meetingDay: data.meetingDay,
          seatCeiling,
          ltRoleCount,
          ltSetupSkippedAt: data.skipLtSetup ? new Date() : null,
        },
      });

      if (rolesToSeed.length > 0) {
        await seedDefaultRoles(tx, created.id, {
          roles: rolesToSeed as DefaultRoleSeed[],
        });
      }
      await seedDefaultSlides(tx, created.id);

      await tx.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          role: "CHAPTER_ADMIN",
          chapterId: created.id,
          firstName: data.adminFirstName,
          lastName: data.adminLastName,
          status: "INACTIVE",
          chapterAccesses: {
            create: { chapterId: created.id, kind: "PRIMARY" },
          },
        },
      });

      return created;
    });

    try {
      await sendAdminWelcomeEmail(
        adminEmail,
        data.adminFirstName,
        data.adminLastName,
        data.chapterName,
        generatedPassword
      );
    } catch (err) {
      console.error("Failed to send welcome email", err);
      // For local development without SMTP configured, print the password so the developer can log in!
      console.log(`\n\n[LOCAL DEV] Admin Account Created!`);
      console.log(`Email: ${adminEmail}`);
      console.log(`Password: ${generatedPassword}\n\n`);
    }

    return NextResponse.json({ data: { chapterId: chapter.id } }, { status: 201 });
  } catch (error: any) {
    console.error("Checkout error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
