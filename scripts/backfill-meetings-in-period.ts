#!/usr/bin/env node
// R15 MR-A — Backfill `MonthlyScore.meetingsInPeriod` for legacy rows.
//
// For every MonthlyScore with `meetingsInPeriod IS NULL`, recompute the
// rolling-6-month meeting count via the same `getRolling6MonthActivityData`
// the live scorer uses and write it back. NO other fields touched.
//
// Idempotent. Safe to re-run. Skips rows where backfill is already done.
//
// Usage:
//   npx tsx scripts/backfill-meetings-in-period.ts [--dry-run] [--limit=N]
//
// Recommended flow:
//   1. SSH to prod, run with --dry-run first, inspect output.
//   2. Run without --dry-run.
//   3. Verify SELECT COUNT(*) FROM "MonthlyScore" WHERE "meetingsInPeriod" IS NULL
//      is 0 (or equals the number of members with no PALMS data for the window).
import { prisma } from "@/lib/prisma";
import { getRolling6MonthActivityData } from "@/lib/scoring/calculator";

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : null;

function log(...parts: unknown[]) {
  console.log(`[backfill-meetings-in-period]`, ...parts);
}

async function main() {
  log(
    `Mode: ${DRY_RUN ? "DRY RUN (no writes)" : "LIVE"}${LIMIT ? `, limit=${LIMIT}` : ""}`,
  );

  const rows = await prisma.monthlyScore.findMany({
    where: { meetingsInPeriod: null },
    select: {
      id: true,
      memberId: true,
      chapterId: true,
      month: true,
    },
    orderBy: [{ chapterId: "asc" }, { month: "asc" }],
    ...(LIMIT ? { take: LIMIT } : {}),
  });

  log(`${rows.length} rows to process.`);

  if (rows.length === 0) {
    log("Nothing to do.");
    return;
  }

  // Cache chapters to avoid N round-trips for `meetingDay`.
  const chapterIds = [...new Set(rows.map((r) => r.chapterId))];
  const chapters = await prisma.chapter.findMany({
    where: { id: { in: chapterIds } },
    select: { id: true, meetingDay: true },
  });
  const meetingDayByChapter = new Map(chapters.map((c) => [c.id, c.meetingDay]));

  let updated = 0;
  let zero = 0;
  let errors = 0;
  const samples: Array<{
    scoreId: string;
    memberId: string;
    month: string;
    meetingsInPeriod: number;
  }> = [];

  for (const row of rows) {
    const meetingDay = meetingDayByChapter.get(row.chapterId);
    if (!meetingDay) {
      errors += 1;
      log(`SKIP ${row.id} (no chapter found for ${row.chapterId})`);
      continue;
    }

    let meetingsInPeriod = 0;
    try {
      const data = await getRolling6MonthActivityData(
        row.memberId,
        row.month,
        meetingDay,
      );
      meetingsInPeriod = data.monthlyActivityData.reduce(
        (sum, m) => sum + m.meetingsInMonth,
        0,
      );
    } catch (err) {
      errors += 1;
      log(
        `ERROR computing for ${row.id}:`,
        err instanceof Error ? err.message : err,
      );
      continue;
    }

    if (meetingsInPeriod === 0) {
      zero += 1;
    }

    if (samples.length < 10) {
      samples.push({
        scoreId: row.id,
        memberId: row.memberId,
        month: row.month,
        meetingsInPeriod,
      });
    }

    if (!DRY_RUN) {
      await prisma.monthlyScore.update({
        where: { id: row.id },
        data: { meetingsInPeriod },
      });
    }
    updated += 1;
  }

  log(`Processed: ${updated} (${DRY_RUN ? "would write" : "wrote"} ${updated})`);
  log(`Rows that computed to 0 meetings (no PALMS data in window): ${zero}`);
  log(`Errors: ${errors}`);
  log(`First ${samples.length} samples:`);
  for (const s of samples) {
    log(
      `  ${s.month}  member=${s.memberId}  meetingsInPeriod=${s.meetingsInPeriod}`,
    );
  }
}

main()
  .catch((err) => {
    console.error("[backfill-meetings-in-period] FATAL:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
