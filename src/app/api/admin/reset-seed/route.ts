import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth-utils";

// ONE-TIME password reset endpoint — protected by a secret token
// Call: GET /api/admin/reset-seed?token=bni-reset-2024
// Remove this file after use.

const RESET_TOKEN = "bni-reset-2024";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (token !== RESET_TOKEN) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const newPassword = "admin123";
  const passwordHash = await hashPassword(newPassword);

  const updated = await prisma.user.updateMany({
    where: { role: "SUPER_ADMIN" },
    data: { passwordHash, status: "ACTIVE" },
  });

  await prisma.user.upsert({
    where: { email: "test@gmail.com" },
    update: { passwordHash, status: "ACTIVE" },
    create: {
      email: "test@gmail.com",
      passwordHash,
      firstName: "Test",
      lastName: "User",
      role: "CHAPTER_ADMIN",
      status: "ACTIVE",
    },
  });

  return NextResponse.json({
    success: true,
    message: `Reset ${updated.count} SUPER_ADMIN account(s) + test@gmail.com → password is now: admin123`,
  });
}
