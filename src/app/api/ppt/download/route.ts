import { NextRequest, NextResponse } from "next/server";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

// GET /api/ppt/download?file=BNI_Kronos_xxx.pptx
export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get("file");
  if (!file || !file.endsWith(".pptx")) {
    return NextResponse.json({ error: "Invalid file" }, { status: 400 });
  }

  const res = await fetch(`${PPT_SERVICE_URL}/static/downloads/${file}`);
  if (!res.ok) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${file}"`,
    },
  });
}
