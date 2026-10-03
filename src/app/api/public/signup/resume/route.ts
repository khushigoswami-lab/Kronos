import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth-utils";
import { createOnboardingCapability } from "@/lib/billing/onboarding-capability";
import { setOnboardingCookie } from "@/lib/billing/onboarding-session";
import { PurchaseError } from "@/lib/billing/purchase-service";
import { purchaseErrorResponse } from "@/lib/billing/purchase-actor";
export async function POST(request: NextRequest) {
  try {
    const parsed = z.object({ email: z.string().email(), password: z.string().min(1).max(200) }).strict().safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid credentials" }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase().trim() } });
    if (!user || !await verifyPassword(parsed.data.password, user.passwordHash)) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    const { pending, capability } = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      const pending = await tx.pendingOnboarding.findFirst({ where: { adminUserId: user.id, status: "PENDING" }, orderBy: { createdAt: "desc" } });
      if (!pending || !current.activationPending || current.status !== "INACTIVE" || current.passwordHash !== user.passwordHash) throw new PurchaseError(403, "Use authenticated Billing or contact your administrator");
      const capability = createOnboardingCapability({ ...pending, now: new Date(), expiresAt: new Date(Date.now() + 24 * 3600_000) });
      await tx.pendingOnboarding.update({ where: { id: pending.id }, data: { capabilityHash: capability.record.capabilityHash, expiresAt: capability.record.expiresAt } });
      return { pending, capability };
    });
    const response = NextResponse.json({ data: { chapterId: pending.chapterId, referenceId: pending.pendingCheckoutReferenceId } });
    setOnboardingCookie(response, pending.id, capability.secret, capability.record.expiresAt);
    return response;
  } catch (error) { return purchaseErrorResponse(error); }
}
