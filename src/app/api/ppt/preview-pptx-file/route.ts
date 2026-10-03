import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  authorizePptChapterAction,
  chapterIdFromLayoutsSrc,
} from "@/lib/ppt/jobs/authorization";
import fs from "fs";
import path from "path";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const src = searchParams.get("src");
    if (!src) {
      return NextResponse.json({ error: "Missing src parameter" }, { status: 400 });
    }

    // Safety check: ensure the src is within public/uploads/layouts
    const cleanSrc = src.replace(/\\/g, "/");
    if (!cleanSrc.startsWith("/uploads/layouts/")) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    const chapterId = chapterIdFromLayoutsSrc(cleanSrc);
    if (!chapterId) {
      return NextResponse.json(
        { error: "Explicit chapter context is required" },
        { status: 400 },
      );
    }

    const authorization = await authorizePptChapterAction(
      session,
      chapterId,
      "ppt.read",
    );
    if (!authorization.ok) {
      return NextResponse.json(
        { error: authorization.error },
        { status: authorization.status },
      );
    }

    // Path-traversal safety: resolve relative to public directory
    const publicDir = path.join(process.cwd(), "public");
    const filePath = path.join(publicDir, cleanSrc);
    const relative = path.relative(publicDir, filePath);

    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return NextResponse.json({ error: "Access denied" }, { status: 400 });
    }

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    // Read file and POST as form data to Flask ppt-service
    const fileBuffer = await fs.promises.readFile(filePath);
    const formData = new FormData();
    const blob = new Blob([fileBuffer], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
    formData.append("file", blob, path.basename(filePath));

    const res = await fetch(`${PPT_SERVICE_URL}/preview-pptx-file`, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: `PPT service error: ${errText}` }, { status: res.status });
    }

    const imageBuffer = await res.arrayBuffer();
    return new NextResponse(imageBuffer, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    console.error("PPTX preview conversion error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
