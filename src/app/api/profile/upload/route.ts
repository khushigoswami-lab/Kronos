/**
 * Profile File Upload API (No auth - public profile form)
 * POST /api/profile/upload - Upload member photo, company logo, product video/photos
 */

import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { profileUploadConfig, type ProfileUploadKind } from "@/lib/validations/profile-uploads";

type UploadType = ProfileUploadKind;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const type = formData.get("type") as UploadType;
    const token = formData.get("token") as string;

    if (!file || !type || !token) {
      return NextResponse.json(
        { error: "File, type, and token are required" },
        { status: 400 }
      );
    }

    const config = profileUploadConfig(type);
    if (!config) {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 });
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

    // Create upload directory
    const uploadDir = path.join(process.cwd(), "public", "uploads", config.folder);
    await mkdir(uploadDir, { recursive: true });

    // Save file with unique name
    const filename = `${token}-${randomUUID()}.${ext}`;
    const filePath = path.join(uploadDir, filename);
    const bytes = await file.arrayBuffer();
    await writeFile(filePath, Buffer.from(bytes));

    const fileUrl = `/uploads/${config.folder}/${filename}`;
    return NextResponse.json({ fileUrl, filename });
  } catch (error) {
    console.error("Error uploading file:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
