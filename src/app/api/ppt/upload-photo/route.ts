import { NextResponse } from "next/server";

// Current profile media uses its reviewed, preservation-aware upload workflow.
// This unreferenced endpoint is retained only as an explicit retirement boundary;
// existing files are deliberately not deleted or rewritten here.
export async function POST() {
  return NextResponse.json(
    { error: "This legacy PPT photo upload endpoint has been retired." },
    { status: 410 },
  );
}
