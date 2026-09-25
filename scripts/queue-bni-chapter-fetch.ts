/**
 * Queue a BNI Connect fetch for any chapter (roster + reports).
 *
 * Use when onboarding a new chapter or re-fetching after a chapter-select fix.
 * Requires DATABASE_URL and a running BNI worker that polls BniFetchJob.
 *
 * Examples:
 *   npx ts-node -O '{"module":"commonjs"}' scripts/queue-bni-chapter-fetch.ts --chapter=poseidon
 *   npx ts-node -O '{"module":"commonjs"}' scripts/queue-bni-chapter-fetch.ts --chapter=ganicus --types=PALMS,SPONSOR
 *   npx ts-node -O '{"module":"commonjs"}' scripts/queue-bni-chapter-fetch.ts --chapter=poseidon --reset-roster
 *   npm run queue-bni-fetch -- --chapter=poseidon --wait
 */

import { PrismaClient, BniReportType } from "@prisma/client";

const prisma = new PrismaClient();

const ALL_REPORT_TYPES: BniReportType[] = [
  "CHAPTER_ROSTER",
  "MEMBER_TRAINING",
  "PALMS",
  "SPONSOR",
  "SLIPS_AUDIT",
  "VISITOR",
];

interface Args {
  chapterSlug: string;
  reportTypes: BniReportType[];
  reportMonth: string | null;
  resetRoster: boolean;
  failStale: boolean;
  wait: boolean;
  waitTimeoutSec: number;
}

function usage(): never {
  console.error(`Usage:
  queue-bni-chapter-fetch.ts --chapter=<slug> [options]

Options:
  --chapter=<slug>     Chapter slug (required), e.g. poseidon
  --types=<list>       Comma-separated report types (default: all)
                       ${ALL_REPORT_TYPES.join(", ")}
  --month=YYYY-MM      Optional report month
  --reset-roster       Delete existing members for this chapter before queueing
                       (use only when roster was contaminated by wrong-chapter fetch)
  --no-fail-stale      Do not supersede PENDING/PROCESSING jobs
  --wait               Poll until job completes or fails
  --wait-timeout=<sec> Max seconds to wait with --wait (default: 900)
`);
  process.exit(1);
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    chapterSlug: "",
    reportTypes: [...ALL_REPORT_TYPES],
    reportMonth: null,
    resetRoster: false,
    failStale: true,
    wait: false,
    waitTimeoutSec: 900,
  };

  for (const arg of argv) {
    if (arg.startsWith("--chapter=")) {
      args.chapterSlug = arg.slice("--chapter=".length).trim().toLowerCase();
    } else if (arg.startsWith("--types=")) {
      const raw = arg.slice("--types=".length).split(",").map((s) => s.trim().toUpperCase());
      const invalid = raw.filter((t) => !ALL_REPORT_TYPES.includes(t as BniReportType));
      if (invalid.length) {
        console.error(`Unknown report type(s): ${invalid.join(", ")}`);
        usage();
      }
      args.reportTypes = raw as BniReportType[];
    } else if (arg.startsWith("--month=")) {
      const month = arg.slice("--month=".length);
      if (!/^\d{4}-\d{2}$/.test(month)) {
        console.error(`Invalid --month=${month} (expected YYYY-MM)`);
        usage();
      }
      args.reportMonth = month;
    } else if (arg === "--reset-roster") {
      args.resetRoster = true;
    } else if (arg === "--no-fail-stale") {
      args.failStale = false;
    } else if (arg === "--wait") {
      args.wait = true;
    } else if (arg.startsWith("--wait-timeout=")) {
      args.waitTimeoutSec = parseInt(arg.slice("--wait-timeout=".length), 10);
    } else if (arg === "--help" || arg === "-h") {
      usage();
    } else {
      console.error(`Unknown argument: ${arg}`);
      usage();
    }
  }

  if (!args.chapterSlug) {
    console.error("Missing required --chapter=<slug>");
    usage();
  }

  return args;
}

async function waitForJob(jobId: string, timeoutSec: number) {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const job = await prisma.bniFetchJob.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        status: true,
        lastError: true,
        completedAt: true,
        attempts: true,
        resultData: true,
      },
    });
    if (!job) {
      throw new Error(`Job ${jobId} disappeared`);
    }
    if (job.status === "COMPLETED" || job.status === "FAILED" || job.status === "CANCELLED") {
      return job;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`Timed out after ${timeoutSec}s waiting for job ${jobId}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const chapter = await prisma.chapter.findUnique({
    where: { slug: args.chapterSlug },
    include: {
      bniCredential: {
        select: { id: true, isValidated: true, validationStatus: true },
      },
    },
  });

  if (!chapter) {
    throw new Error(`Chapter not found for slug "${args.chapterSlug}"`);
  }
  if (!chapter.bniCredential) {
    throw new Error(
      `Chapter "${chapter.name}" (${chapter.slug}) has no BNI credentials configured`
    );
  }

  let deletedMembers = 0;
  if (args.resetRoster) {
    const deleted = await prisma.member.deleteMany({ where: { chapterId: chapter.id } });
    deletedMembers = deleted.count;
  }

  let staleFailed = 0;
  if (args.failStale) {
    const stale = await prisma.bniFetchJob.updateMany({
      where: {
        chapterId: chapter.id,
        status: { in: ["PENDING", "PROCESSING"] },
      },
      data: {
        status: "FAILED",
        lastError: `Superseded by queue-bni-chapter-fetch for ${chapter.slug}`,
        completedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
    });
    staleFailed = stale.count;
  }

  const admin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
    select: { id: true, email: true },
  });

  const job = await prisma.bniFetchJob.create({
    data: {
      chapterId: chapter.id,
      reportTypes: args.reportTypes,
      reportMonth: args.reportMonth,
      priority: 100,
      status: "PENDING",
      triggeredBy: admin?.id ?? "queue-bni-chapter-fetch",
      triggerType: "MANUAL",
    },
  });

  const summary = {
    chapterId: chapter.id,
    chapter: chapter.name,
    slug: chapter.slug,
    credValidated: chapter.bniCredential.isValidated,
    validationStatus: chapter.bniCredential.validationStatus,
    deletedMembers,
    staleFailed,
    jobId: job.id,
    reportTypes: job.reportTypes,
    reportMonth: job.reportMonth,
    triggeredBy: admin?.email ?? job.triggeredBy,
  };

  console.log(JSON.stringify(summary, null, 2));

  if (args.wait) {
    console.error(`Waiting up to ${args.waitTimeoutSec}s for job ${job.id}...`);
    const finalJob = await waitForJob(job.id, args.waitTimeoutSec);
    console.log(
      JSON.stringify(
        {
          finalStatus: finalJob.status,
          attempts: finalJob.attempts,
          lastError: finalJob.lastError,
          completedAt: finalJob.completedAt,
        },
        null,
        2
      )
    );
    if (finalJob.status !== "COMPLETED") {
      process.exit(2);
    }

    const memberCount = await prisma.member.count({
      where: { chapterId: chapter.id, status: "ACTIVE" },
    });
    const sample = await prisma.member.findMany({
      where: { chapterId: chapter.id, status: "ACTIVE" },
      orderBy: { lastName: "asc" },
      take: 8,
      select: { firstName: true, lastName: true, email: true },
    });
    console.log(
      JSON.stringify(
        {
          activeMembers: memberCount,
          sampleMembers: sample.map((m) => `${m.firstName} ${m.lastName}`.trim()),
        },
        null,
        2
      )
    );
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
