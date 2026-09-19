import { NextRequest, NextResponse } from "next/server";
import { resolveChapterByToken } from "@/lib/public-token";

type RouteParams = { params: Promise<{ token: string }> };

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { token } = await params;
    const body = await request.json();
    const { pin } = body;

    if (!pin) {
      return NextResponse.json({ error: "PIN is required" }, { status: 400 });
    }

    const chapter = await resolveChapterByToken(token);
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const settings = chapter.settings as Record<string, any>;
    const correctPin = settings?.publicPin;

    if (!correctPin) {
      return NextResponse.json({ success: true });
    }

    if (pin !== correctPin) {
      return NextResponse.json({ error: "Incorrect PIN" }, { status: 401 });
    }

    const res = NextResponse.json({ success: true });
    // Remove persistent cookie so page refreshes always require the PIN
    res.cookies.delete(`public_pin_auth_${chapter.id}`);
    return res;
  } catch (error) {
    console.error("Error verifying PIN:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
