import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isChapterOperator } from "@/lib/authorization";
import { resetLtPasswordSchema } from "@/lib/validations/lt-user";
import { hashPassword, generateRandomPassword } from "@/lib/auth-utils";

type RouteParams = { params: Promise<{ chapterId: string; userId: string }> };

// POST /api/chapters/[chapterId]/lt-users/[userId]/reset-password
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, userId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!(await isChapterOperator(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden: Chapter Admin access required" }, { status: 403 });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: userId,
        chapterId,
        role: "LT_MEMBER",
      },
    });

    if (!user) {
      return NextResponse.json({ error: "LT user not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = resetLtPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const finalPassword = parsed.data.password && parsed.data.password.trim().length >= 8
      ? parsed.data.password.trim()
      : generateRandomPassword();

    const passwordHash = await hashPassword(finalPassword);

    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        status: "ACTIVE", // Re-activate account on password reset
      },
    });

    return NextResponse.json({
      ok: true,
      tempPassword: finalPassword,
      message: "Password reset successfully",
    });
  } catch (error) {
    console.error("Error resetting LT user password:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
