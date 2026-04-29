import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

// Curated list of font family names safe to use in a generated .pptx.
// These names are passed verbatim into python-pptx's `font.name`. PowerPoint
// resolves them at open time using the viewer's installed fonts; if a font
// isn't installed locally, PowerPoint substitutes a fallback.
//
// Bundling custom fonts inside the .pptx is a future enhancement (would
// require font subsetting + embedding). For now, the editor's font dropdown
// is gated to this list so admins can't pick fonts that won't render
// reliably.
//
// Roman / sans-serif first, monospace last. Order is the order the editor
// shows in the dropdown.

const SAFE_FONT_FAMILIES: ReadonlyArray<{ family: string; category: "sans" | "serif" | "mono" }> = [
  { family: "Calibri", category: "sans" }, // PowerPoint default
  { family: "Arial", category: "sans" },
  { family: "Helvetica", category: "sans" },
  { family: "Verdana", category: "sans" },
  { family: "Tahoma", category: "sans" },
  { family: "Trebuchet MS", category: "sans" },
  { family: "Segoe UI", category: "sans" },
  { family: "Times New Roman", category: "serif" },
  { family: "Georgia", category: "serif" },
  { family: "Cambria", category: "serif" },
  { family: "Garamond", category: "serif" },
  { family: "Courier New", category: "mono" },
  { family: "Consolas", category: "mono" },
];

// GET /api/fonts — list font families admins can pick in the editor.
// Auth-gated like other layout APIs; the list is static today but the
// endpoint exists so a future "add a custom font" feature has a home.
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ fonts: SAFE_FONT_FAMILIES });
}
