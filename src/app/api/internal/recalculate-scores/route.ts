import { NextRequest, NextResponse } from "next/server";
import { recalculateAllScores, calculateChapterScores } from "@/lib/scoring/calculator";

const WORKER_API_KEY = process.env.WORKER_API_KEY;

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get("x-api-key");
  if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { chapterId, month } = body;

  if (!chapterId) {
    return NextResponse.json({ error: "chapterId required" }, { status: 400 });
  }

  if (month) {
    const result = await calculateChapterScores(chapterId, month);
    return NextResponse.json({
      month,
      scored: result.success,
      noData: result.noData,
      failed: result.failed,
    });
  }

  const result = await recalculateAllScores(chapterId);

  return NextResponse.json({
    success: true,
    monthsProcessed: result.monthsProcessed,
    membersProcessed: result.membersProcessed,
  });
}
