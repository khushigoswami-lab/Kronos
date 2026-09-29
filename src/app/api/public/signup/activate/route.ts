import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { seedActiveModuleSubscriptions } from "@/lib/seed-active-modules";

const activateSchema = z.object({
  chapterId: z.string().min(1),
  /** Accepted for backward compat; all ACTIVE catalog modules are always provisioned. */
  moduleKeys: z.array(z.string()).default([]),
});

// POST /api/public/signup/activate
//
// STUB — no real charge happens here. Per
// docs/plans/2026-07-03-real-module-subscription-billing.md §5, a self-serve
// signup's CHAPTER_ADMIN user is created INACTIVE and can't log in until a
// real Razorpay payment webhook flips it to ACTIVE. That gateway isn't wired
// up yet (no credentials exist), so this route stands in for the webhook:
// clicking "Activate" on /onboarding/purchase calls this directly, no charge,
// flips status to ACTIVE, and provisions signup modules as ACTIVE plus
// addon modules (Presentation) as inactive (EXPIRED) until purchased.
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = activateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "chapterId is required" }, { status: 400 });
  }
  const { chapterId } = parsed.data;

  const admin = await prisma.user.findFirst({
    where: { chapterId, role: "CHAPTER_ADMIN" },
  });

  if (!admin) {
    return NextResponse.json({ error: "Signup not found" }, { status: 404 });
  }

  const wasAlreadyActive = admin.status === "ACTIVE";

  if (!wasAlreadyActive) {
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: "ACTIVE" },
    });
  }

  const seeded = await seedActiveModuleSubscriptions(prisma, chapterId);

  return NextResponse.json({
    data: {
      activated: true,
      alreadyActive: wasAlreadyActive,
      subscribedModules: seeded.keys,
    },
  });
}
