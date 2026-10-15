/**
 * Legacy profile-token upload API, bound to the stored member and OTP policy.
 * POST /api/profile/upload - Upload member photo, company logo, product video/photos
 */

import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { memberImageSvgError, profileUploadConfig, type ProfileUploadKind } from "@/lib/validations/profile-uploads";
import { prisma } from "@/lib/prisma";
import { requirePublicProfilePin } from "@/lib/public-pin";
import { requireProfileAccess } from "@/lib/profile-access";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { resolvePublicProfileAliasWithPrisma } from "@/lib/profile-consolidation-route-adapter";

type UploadType = ProfileUploadKind;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const type = formData.get("type");
    const token = formData.get("token");

    if (!file || typeof file === "string" || typeof type !== "string" || !type || typeof token !== "string" || !token) {
      return NextResponse.json(
        { error: "File, type, and token are required" },
        { status: 400 }
      );
    }

    const config = profileUploadConfig(type as UploadType);
    if (!config) {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 });
    }

    const isMemberImage = type === "member-photo" || type === "company-logo";
    if (isMemberImage) {
      const svgError = memberImageSvgError(file);
      if (svgError) return NextResponse.json({ error: svgError }, { status: 400 });
    }

    // Validate file extension
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !config.allowedExts.includes(ext)) {
      return NextResponse.json(
        { error: `Invalid file format. Allowed: ${config.allowedExts.join(", ")}` },
        { status: 400 }
      );
    }

    // Validate file size
    if (file.size > config.maxSize) {
      const maxMB = Math.round(config.maxSize / (1024 * 1024));
      return NextResponse.json(
        { error: `File too large. Maximum: ${maxMB} MB` },
        { status: 400 }
      );
    }

    const pinBlock = await requirePublicProfilePin(request, token, prisma);
    if (pinBlock) return pinBlock;
    const profile = await prisma.memberProfile.findUnique({
      where: { profileToken: token },
      include: {
        member: {
          select: {
            id: true, chapterId: true, email: true, status: true,
            chapter: { select: { status: true, settings: true } },
          },
        },
      },
    });
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const alias = await resolvePublicProfileAliasWithPrisma({
      sourceChapterId: profile.member.chapterId,
      sourceMemberId: profile.member.id,
      sourceProfileId: profile.id,
    }, prisma);
    if (alias.kind === "CANONICAL_REDIRECT") {
      const access = await requireProfileAccess(request, {
        chapterSettings: profile.member.chapter.settings,
        chapterId: profile.member.chapterId,
        memberId: profile.member.id,
        recipient: resolveTrustedProfileOtpRecipient(profile.member.email),
      });
      if (!access.ok) return access.response;
      return NextResponse.json({
        error: "This profile has moved to its canonical member record",
        canonicalUrl: alias.canonicalUrl,
        requiresCanonicalOtpReverification: true,
      }, { status: 409 });
    }
    if (profile.member.chapter.status !== "ACTIVE" || profile.member.status !== "ACTIVE") {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    const access = await requireProfileAccess(request, {
      chapterSettings: profile.member.chapter.settings,
      chapterId: profile.member.chapterId,
      memberId: profile.member.id,
      recipient: resolveTrustedProfileOtpRecipient(profile.member.email),
    });
    if (!access.ok) return access.response;

    const bytes = Buffer.from(await file.arrayBuffer());
    if (isMemberImage) {
      const svgError = memberImageSvgError(file, bytes);
      if (svgError) return NextResponse.json({ error: svgError }, { status: 400 });
    }

    // Create upload directory only after stored identity and access checks.
    const uploadDir = path.join(process.cwd(), "uploads", profile.member.chapterId, profile.member.id);
    await mkdir(uploadDir, { recursive: true });

    // Save file with unique name
    const filename = `${randomUUID()}.${ext}`;
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, bytes);

    const fileUrl = `/uploads/${profile.member.chapterId}/${profile.member.id}/${filename}`;
    return NextResponse.json({ fileUrl, filename });
  } catch (error) {
    console.error("Error uploading file:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
