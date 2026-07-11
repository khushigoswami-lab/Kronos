import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/public/signup/check-email?email=... — used for the on-blur
// duplicate-email check in signup Step 2, so a taken email surfaces
// immediately instead of only failing at final submit.
export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get("email");

  if (!email) {
    return NextResponse.json({ error: "email is required" }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });

  return NextResponse.json({ available: !existing });
}
