/**
 * Internal BNI Fetch Submit API Endpoint
 * POST /api/internal/bni-fetch/submit - worker report import boundary.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { ImportSource, Prisma } from "@prisma/client";
import { parseHtmlPalmsReport, parseHtmlSponsorReport, parseHtmlVisitorReport } from "@/lib/import/html-parser";
import { MemberMatcher } from "@/lib/import/member-matcher";
import { normalizeName } from "@/lib/import/fuzzy-match";
import { recalculateAllScores, getRolling6Months } from "@/lib/scoring/calculator";
import { titleCaseName } from "@/lib/utils";
import { checkFetchTransitionAndAlert } from "@/lib/bni-fetch-alerts";
import {
  InternalBniSubmissionConflictError,
  isInternalBniSubmissionError,
  withClaimedBniSubmission,
} from "@/lib/internal-bni-fetch-job-claim";
import {
  aggregatePalmsRow,
  type PalmsBase,
  type SlipsDraft,
} from "./aggregate";
import { validateChapterName } from "@/lib/import/validator";
import { validateSlipsChapterName } from "@/lib/import/slips-chapter-validator";
import { resolveBniConnectChapterName } from "@/lib/bni-connect-chapter-name";
import {
  parseRetainedLifetimeSponsorship,
  readRetainedLifetimeSponsorships,
} from "@/lib/import/retained-lifetime-sponsorships";
import { assertRtLockAllowsImport } from "@/lib/bni-automation/rt-lock-guard";
import { shouldSkipDeactivation, syncRosterMember } from "@/lib/import/roster-sync";
import type { MemberMatch } from "@/types/import";
import { matchRosterNames, normalizeRosterName as rosterName, rosterReviewAlerts } from "@/lib/import/roster-matcher";
import { loadVisitorInviterMatcher } from "@/lib/import/visitor-inviter";

const WORKER_API_KEY = process.env.WORKER_API_KEY;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveImportUser(triggeredBy: string | null): string {
  if (triggeredBy && (UUID_RE.test(triggeredBy) || triggeredBy === "BNI_WORKER")) return triggeredBy;
  return "BNI_WORKER";
}

const submitSchema = z.object({
  jobId: z.string().uuid(),
  reportType: z.enum(["PALMS", "SPONSOR", "SLIPS_AUDIT"]),
  htmlContent: z.string().min(100, "HTML content too short"),
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  workerId: z.string().trim().min(1),
});

type SubmissionReceipt = {
  success: boolean;
  response: Record<string, unknown>;
  alert: {
    chapterId: string;
    chapterName: string;
    reportType: "PALMS" | "SPONSOR" | "SLIPS_AUDIT";
    previousSuccess: boolean | null;
    errorMessage: string | null;
  };
  recalculate: "PALMS" | "SLIPS_AUDIT" | "SPONSOR" | null;
};

export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get("x-api-key");
    if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = submitSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
    }
    const { jobId, reportType, htmlContent, reportMonth, workerId } = parsed.data;

    const accepted = await withClaimedBniSubmission<SubmissionReceipt>({
      jobId,
      workerId,
      reportType,
      expectedReportTypes: [reportType],
      payload: { htmlContent, reportMonth: reportMonth ?? null },
    }, async ({ tx, job }) => {
      if (job.reportMonth && reportMonth && job.reportMonth !== reportMonth) {
        throw new InternalBniSubmissionConflictError(
          "The submitted report month does not match the persisted job report month.",
        );
      }
      const effectiveMonth = job.reportMonth ?? reportMonth ?? getCurrentMonth();
      const chapter = await tx.chapter.findUnique({
        where: { id: job.chapterId },
        select: {
          name: true,
          timezone: true,
          meetingDay: true,
          slipCutoffDayOffset: true,
          slipCutoffTimeOfDay: true,
        },
      });
      const chapterName = chapter?.name ?? job.chapterId;

      // R&T lock, last line of defence: once the lock for the upcoming meeting is effective, no job
      // but the lock itself may import PALMS or SLIPS_AUDIT until the meeting day ends. Refused here,
      // before anything is parsed or written (409). Replays never get this far: their receipt is
      // answered by withClaimedBniSubmission without running this callback.
      if (chapter && (reportType === "PALMS" || reportType === "SLIPS_AUDIT")) {
        await assertRtLockAllowsImport(tx, { job, chapter }, reportType, new Date());
      }

      if (reportType === "PALMS") {
        const imported = await processPalmsHtml(tx, job.chapterId, htmlContent, effectiveMonth, job.triggeredBy);
        const previous = await tx.bniFetchHistory.findFirst({
          where: { chapterId: job.chapterId, reportType: "PALMS" },
          orderBy: { createdAt: "desc" },
          select: { success: true },
        });
        await tx.bniFetchHistory.create({
          data: {
            chapterId: job.chapterId,
            jobId: job.id,
            reportType: "PALMS",
            success: imported.success,
            reportMonth: effectiveMonth,
            recordsFound: imported.membersProcessed,
            recordsImported: imported.membersMatched,
            errorMessage: imported.errors?.join("; ") || null,
            importBatchId: imported.importBatchId,
            startedAt: new Date(),
            completedAt: new Date(),
            metadata: { workerId, membersCreated: imported.membersCreated } as Prisma.InputJsonValue,
          },
        });
        return {
          success: imported.success,
          response: {
            success: imported.success,
            membersProcessed: imported.membersProcessed,
            membersMatched: imported.membersMatched,
            membersCreated: imported.membersCreated,
            errors: imported.errors,
            alerts: imported.alerts,
          },
          alert: {
            chapterId: job.chapterId,
            chapterName,
            reportType: "PALMS",
            previousSuccess: previous?.success ?? null,
            errorMessage: imported.errors?.join("; ") ?? null,
          },
          recalculate: imported.success ? "PALMS" : null,
        };
      }

      if (reportType === "SPONSOR") {
        const imported = await processSponsorHtml(tx, job.chapterId, htmlContent, effectiveMonth, job.triggeredBy);
        const previous = await tx.bniFetchHistory.findFirst({
          where: { chapterId: job.chapterId, reportType: "SPONSOR" },
          orderBy: { createdAt: "desc" },
          select: { success: true },
        });
        await tx.bniFetchHistory.create({
          data: {
            chapterId: job.chapterId,
            jobId: job.id,
            reportType: "SPONSOR",
            success: imported.success,
            reportMonth: effectiveMonth,
            recordsFound: imported.sponsorsProcessed,
            recordsImported: imported.membersUpdated,
            errorMessage: imported.errors?.join("; ") || null,
            startedAt: new Date(),
            completedAt: new Date(),
            metadata: { workerId, unmatchedSponsors: imported.unmatchedSponsors } as Prisma.InputJsonValue,
          },
        });
        return {
          success: imported.success,
          response: {
            success: imported.success,
            sponsorsProcessed: imported.sponsorsProcessed,
            membersUpdated: imported.membersUpdated,
            unmatchedSponsors: imported.unmatchedSponsors,
            errors: imported.errors,
          },
          alert: {
            chapterId: job.chapterId,
            chapterName,
            reportType: "SPONSOR",
            previousSuccess: previous?.success ?? null,
            errorMessage: imported.success ? null : imported.errors?.join("; ") ?? null,
          },
          recalculate: imported.success ? "SPONSOR" : null,
        };
      }

      const imported = await processSlipsAuditHtml(tx, job.chapterId, htmlContent, effectiveMonth, job.triggeredBy);
      const previous = await tx.bniFetchHistory.findFirst({
        where: { chapterId: job.chapterId, reportType: "SLIPS_AUDIT" },
        orderBy: { createdAt: "desc" },
        select: { success: true },
      });
      await tx.bniFetchHistory.create({
        data: {
          chapterId: job.chapterId,
          jobId: job.id,
          reportType: "SLIPS_AUDIT",
          success: imported.success,
          reportMonth: imported.meetingMonth,
          recordsFound: imported.membersInReport,
          recordsImported: imported.membersMatched,
          errorMessage: imported.errors?.join("; ") || null,
          startedAt: new Date(),
          completedAt: new Date(),
          metadata: {
            workerId,
            meetingDate: imported.meetingDate,
            activatedCount: imported.activatedCount,
            deactivatedCount: imported.deactivatedCount,
            membersCreated: imported.membersCreated,
          } as Prisma.InputJsonValue,
        },
      });
      return {
        success: imported.success,
        response: {
          success: imported.success,
          meetingDate: imported.meetingDate,
          meetingMonth: imported.meetingMonth,
          membersInReport: imported.membersInReport,
          membersMatched: imported.membersMatched,
          activatedCount: imported.activatedCount,
          deactivatedCount: imported.deactivatedCount,
          membersCreated: imported.membersCreated,
          errors: imported.errors,
          alerts: imported.alerts,
        },
        alert: {
          chapterId: job.chapterId,
          chapterName,
          reportType: "SLIPS_AUDIT",
          previousSuccess: previous?.success ?? null,
          errorMessage: imported.errors?.join("; ") ?? null,
        },
        recalculate: imported.success ? "SLIPS_AUDIT" : null,
      };
    }, { maxWait: 15_000, timeout: 60_000 });

    if (!accepted.replayed) {
      try {
        await checkFetchTransitionAndAlert({
          ...accepted.result.alert,
          currentSuccess: accepted.result.success && !(Array.isArray(accepted.result.response.alerts) && accepted.result.response.alerts.length),
        });
      } catch (error) {
        console.error("Fetch transition alert failed:", error);
      }
      if (accepted.result.recalculate === "PALMS") {
        await recalculateAllScores(accepted.chapterId).catch((error) =>
          console.error("Score recalculation failed after PALMS:", error),
        );
      }
      if (accepted.result.recalculate === "SLIPS_AUDIT") {
        recalculateAllScores(accepted.chapterId).catch((error) =>
          console.error("Score recalculation failed after SLIPS_AUDIT:", error),
        );
      }
      if (accepted.result.recalculate === "SPONSOR") {
        await recalculateAllScores(accepted.chapterId).catch((error) =>
          console.error("Score recalculation failed after SPONSOR:", error),
        );
      }
    }

    return NextResponse.json({ ...accepted.result.response, replayed: accepted.replayed });
  } catch (error) {
    if (isInternalBniSubmissionError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error processing BNI fetch submission:", error);
    return NextResponse.json({ error: "Failed to process submission" }, { status: 500 });
  }
}
interface PalmsImportResult {
  success: boolean;
  membersProcessed: number;
  membersMatched: number;
  membersCreated: number;
  errors?: string[];
  importBatchId?: string;
  alerts?: ReturnType<typeof rosterReviewAlerts>;
}

function rosterReviewErrors(unmatched: MemberMatch[]): string[] {
  return unmatched.map(match => `ALL member deactivation skipped. BNI name "${match.inputName}" needs admin review: no unique identity. ` +
    (match.suggestions ?? []).map(candidate => candidate.memberName).join(", "));
}

async function rosterReviewRecords(
  tx: Prisma.TransactionClient,
  chapterId: string,
  filePrefix: string,
  matches: { matched: MemberMatch[]; unmatched: MemberMatch[] },
): Promise<Prisma.InputJsonObject[]> {
  const records: Prisma.InputJsonObject[] = [];
  const hints = new Map<string, Prisma.InputJsonObject>();
  // An exact repeat fetch no longer enters unmatched. Retain its informational
  // hint only while this report still resolves the same name to the same identity.
  const previous = await tx.importBatch.findFirst({ where: { chapterId, fileName: { startsWith: filePrefix } },
    orderBy: [{ importedAt: "desc" }, { id: "desc" }], select: { errors: true } });
  if (Array.isArray(previous?.errors)) for (const entry of previous.errors) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)
      || entry.kind !== "BNI_NAME_SPELLING_HINT" || typeof entry.name !== "string"
      || typeof entry.memberId !== "string" || !Array.isArray(entry.suggestions)) continue;
    if (matches.matched.some(match => match.inputName === entry.name && match.memberId === entry.memberId)) {
      hints.set(entry.name, { kind: entry.kind, name: entry.name, memberId: entry.memberId, suggestions: entry.suggestions });
    }
  }
  for (const match of matches.unmatched) {
    const resolved = matches.matched.find(candidate => candidate.inputName === match.inputName);
    if (!resolved) records.push({ kind: "BNI_NAME_REVIEW", name: match.inputName, suggestions: match.suggestions ?? [] });
    else if (match.suggestions?.length && resolved.memberId) hints.set(match.inputName, {
      kind: "BNI_NAME_SPELLING_HINT", name: match.inputName, memberId: resolved.memberId, suggestions: match.suggestions,
    });
  }
  return [...records, ...hints.values()];
}

async function processPalmsHtml(
  tx: Prisma.TransactionClient,
  chapterId: string,
  htmlContent: string,
  reportMonth: string,
  userId: string | null
): Promise<PalmsImportResult> {
  const parseResult = parseHtmlPalmsReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      membersProcessed: 0,
      membersMatched: 0,
      membersCreated: 0,
      errors: [parseResult.error || "Failed to parse HTML content"],
    };
  }

  const palmsData = parseResult.data;

  // Serialize roster writers across separate claimed jobs for this chapter.
  await tx.$executeRaw(Prisma.sql`SELECT 1 FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);

  // Need the chapter's meeting day for the date-aware slipsDraft check.
  const chapter = await tx.chapter.findUnique({
    where: { id: chapterId },
    select: {
      meetingDay: true,
      name: true,
      bniCredential: { select: { bniConnectChapterName: true } },
    },
  });
  if (!chapter) {
    return {
      success: false,
      membersProcessed: 0,
      membersMatched: 0,
      membersCreated: 0,
      errors: [`Chapter not found: ${chapterId}`],
    };
  }

  const expectedChapterName = resolveBniConnectChapterName(
    chapter.name,
    chapter.bniCredential?.bniConnectChapterName
  );
  const chapterValidation = validateChapterName(
    palmsData.metadata.chapterName,
    expectedChapterName
  );
  if (!chapterValidation.isValid) {
    return {
      success: false,
      membersProcessed: 0,
      membersMatched: 0,
      membersCreated: 0,
      errors: chapterValidation.errors.map((e) => e.message),
    };
  }

  const meetingDay = chapter.meetingDay;

  // Get ALL chapter members for matching (not just active)
  const members = await tx.member.findMany({
    where: { chapterId },
    select: { id: true, firstName: true, lastName: true, status: true, waitingForBni: true, removedByAdminAt: true },
  });

  const palmsMatch = matchRosterNames(members, palmsData.members);

  // Auto-create members for unmatched names
  // GUARD: reject obviously invalid names (error messages parsed as member data)
  const INVALID_NAME_PATTERNS = ["no matching records", "error", "not found", "no data", "no results"];
  let membersCreated = 0;
  for (const unmatched of palmsMatch.unmatched) {
    if (unmatched.resolution === "ambiguous") continue;
    const palmsRow = palmsData.members.find(
      (m) => rosterName(m.fullName) === rosterName(unmatched.inputName)
    );
    if (!palmsRow || !palmsRow.firstName) continue;

    // Skip names that look like error messages
    const nameToCheck = (palmsRow.fullName || `${palmsRow.firstName} ${palmsRow.lastName}`).toLowerCase();
    if (INVALID_NAME_PATTERNS.some((p) => nameToCheck.includes(p))) {
      console.warn(`[GUARD] Skipping invalid member name: "${palmsRow.fullName}"`);
      continue;
    }

    // Retain generated-email adoption for established members. Waiting members
    // require the same normalized exact name; a collision alone cannot link them.
    const email = `${normalizeName(palmsRow.firstName)}.${normalizeName(palmsRow.lastName || "unknown")}@kronos.bni`.replace(/\s+/g, "");
    const existingByEmail = await tx.member.findUnique({
      where: { chapterId_email: { chapterId, email } },
      select: { id: true, firstName: true, lastName: true, waitingForBni: true },
    });

    let resolvedMemberId: string;
    if (existingByEmail) {
      if (existingByEmail.waitingForBni && rosterName(`${existingByEmail.firstName} ${existingByEmail.lastName}`) !== rosterName(palmsRow.fullName)) {
        unmatched.suggestions = [{ memberId: existingByEmail.id,
          memberName: `${existingByEmail.firstName} ${existingByEmail.lastName}`, score: 0 }];
        continue;
      }
      resolvedMemberId = existingByEmail.id;
      console.warn(
        `[AUTO-CREATE] Adopted existing member for "${palmsRow.fullName}" via email ` +
          `${email} (stored name: ${existingByEmail.firstName} ${existingByEmail.lastName})`
      );
    } else {
      const newMember = await tx.member.create({
        data: {
          chapterId,
          firstName: titleCaseName(palmsRow.firstName),
          lastName: titleCaseName(palmsRow.lastName || ""),
          email,
          company: "TBD",
          category: "TBD",
          joinDate: new Date(`${reportMonth}-01`),
          status: "ACTIVE",
        },
      });
      resolvedMemberId = newMember.id;
      membersCreated++;
    }

    // Add to matched list so their data gets imported below
    palmsMatch.matched.push({
      inputName: unmatched.inputName,
      memberId: resolvedMemberId,
      memberName: `${palmsRow.firstName} ${palmsRow.lastName}`.trim(),
      confidence: "exact",
      score: 100,
    });
  }

  const unresolved = palmsMatch.unmatched.filter(match => !palmsMatch.matched.some(resolved => resolved.inputName === match.inputName));
  const reviewRecords = await rosterReviewRecords(tx, chapterId, "PALMS_BNI_", palmsMatch);
  const importBatch = await tx.importBatch.create({
    data: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth,
      fileName: `PALMS_BNI_${reportMonth}.html`,
      rowsTotal: palmsData.members.length,
      rowsSuccessful: palmsMatch.matched.length,
      rowsFailed: unresolved.length,
      errors: reviewRecords.length ? reviewRecords : undefined,
      importedBy: resolveImportUser(userId),
    },
  });

  let fromPalms = 0;

  for (const match of palmsMatch.matched) {
    if (!match.memberId) continue;

    const palmsRow = palmsData.members.find(
      (m) => rosterName(m.fullName) === rosterName(match.inputName)
    );
    if (!palmsRow) continue;

    // Check if SLIPS_DRAFT data was already imported for this month
    const existing = await tx.rawActivityData.findUnique({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth,
          reportType: "MONTHLY",
        },
      },
    });

    const existingRaw: Record<string, unknown> = existing
      ? (existing.rawRowData as Record<string, unknown> | null) ?? {}
      : await readRetainedLifetimeSponsorships(tx, {
          chapterId, memberId: match.memberId, reportMonth,
        });
    const prevPalmsBase = existingRaw.palmsBase
      ? (existingRaw.palmsBase as PalmsBase)
      : null;
    const slipsDraft = existingRaw.slipsDraft
      ? (existingRaw.slipsDraft as SlipsDraft)
      : null;

    const {
      palmsBase,
      effectiveSlipsDraft,
      slipsCovered,
      finalAttendanceCount,
      finalTotalMeetings,
      finalAttendanceRate,
    } = aggregatePalmsRow(palmsRow, prevPalmsBase, slipsDraft, {
      reportMonth,
      meetingDay,
    });

    // Preserve other rawRowData keys (e.g. lifetimeSponsorships from SPONSOR);
    // drop slipsDraft once PALMS has subsumed it.
    const mergedRaw = (slipsCovered
      ? { ...existingRaw, palmsBase, slipsDraft: null }
      : { ...existingRaw, palmsBase, slipsDraft }) as unknown as Prisma.InputJsonValue;

    await tx.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth,
          reportType: "MONTHLY",
        },
      },
      create: {
        memberId: match.memberId,
        chapterId,
        reportMonth,
        reportType: "MONTHLY",
        attendanceRate: new Prisma.Decimal(finalAttendanceRate),
        attendanceCount: finalAttendanceCount,
        totalMeetings: finalTotalMeetings,
        referralsGiven:
          palmsBase.referralsGiven + (effectiveSlipsDraft?.referralsGiven ?? 0),
        referralsReceived:
          palmsBase.referralsReceived +
          (effectiveSlipsDraft?.referralsReceived ?? 0),
        oneToOnes:
          palmsBase.oneToOnes + (effectiveSlipsDraft?.oneToOnes ?? 0),
        weeksInPeriod: 4,
        ceus: new Prisma.Decimal(
          palmsBase.ceus + (effectiveSlipsDraft?.ceus ?? 0)
        ),
        visitorsInvited:
          palmsBase.visitorsInvited +
          (effectiveSlipsDraft?.visitorsInvited ?? 0),
        tyfcbValue: new Prisma.Decimal(
          palmsBase.tyfcbValue + (effectiveSlipsDraft?.tyfcbValue ?? 0)
        ),
        sponsorships: 0,
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: mergedRaw,
      },
      update: {
        attendanceRate: new Prisma.Decimal(finalAttendanceRate),
        attendanceCount: finalAttendanceCount,
        totalMeetings: finalTotalMeetings,
        referralsGiven:
          palmsBase.referralsGiven + (effectiveSlipsDraft?.referralsGiven ?? 0),
        referralsReceived:
          palmsBase.referralsReceived +
          (effectiveSlipsDraft?.referralsReceived ?? 0),
        oneToOnes:
          palmsBase.oneToOnes + (effectiveSlipsDraft?.oneToOnes ?? 0),
        ceus: new Prisma.Decimal(
          palmsBase.ceus + (effectiveSlipsDraft?.ceus ?? 0)
        ),
        visitorsInvited:
          palmsBase.visitorsInvited +
          (effectiveSlipsDraft?.visitorsInvited ?? 0),
        tyfcbValue: new Prisma.Decimal(
          palmsBase.tyfcbValue + (effectiveSlipsDraft?.tyfcbValue ?? 0)
        ),
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: mergedRaw,
      },
    });

    fromPalms++;
  }

  // When the report chapter name matches, PALMS roster is authoritative:
  // deactivate members not in this report (fixes wrong-chapter imports).
  const reportMemberIds = new Set(
    palmsMatch.matched
      .map((m) => m.memberId)
      .filter((id): id is string => Boolean(id))
  );
  const rosterAuthoritative = Boolean(palmsData.metadata.chapterName?.trim());

  if (rosterAuthoritative) {
    let activatedCount = 0;
    let deactivatedCount = 0;

    const currentActiveCount = members.filter((m) => m.status === "ACTIVE" && !m.waitingForBni).length;
    const matchedActiveCount = members.filter(
      (m) => m.status === "ACTIVE" && !m.waitingForBni && reportMemberIds.has(m.id)
    ).length;
    const skipDeactivation = unresolved.length > 0 || shouldSkipDeactivation(currentActiveCount, matchedActiveCount);

    if (unresolved.length) {
      console.warn(`[ROSTER_REVIEW] ${unresolved.length} unresolved BNI names. ALL member deactivation skipped; chapter admin review required.`);
    } else if (skipDeactivation) {
      console.warn(
        `[GUARD] PALMS report matched only ${matchedActiveCount}/${currentActiveCount} active members. ` +
          `Skipping deactivation to prevent mass data loss. Report may be invalid.`
      );
    }

    for (const member of members) {
      const transition = await syncRosterMember(tx, member, {
        chapterId, isMatched: reportMemberIds.has(member.id), skipDeactivation,
      });
      if (transition === "activated") activatedCount++;
      if (transition === "deactivated") deactivatedCount++;
    }

    if (activatedCount > 0 || deactivatedCount > 0) {
      console.log(
        `[PALMS ROSTER] Chapter "${chapter.name}": activated ${activatedCount}, ` +
          `deactivated ${deactivatedCount} (report had ${reportMemberIds.size} members)`
      );
    }
  }

  return {
    success: true,
    membersProcessed: palmsData.members.length,
    membersMatched: palmsMatch.matched.length,
    membersCreated,
    importBatchId: importBatch.id,
    errors: unresolved.length ? rosterReviewErrors(unresolved) : undefined,
    alerts: rosterReviewAlerts(unresolved),
  };
}

interface SponsorImportResult {
  success: boolean;
  sponsorsProcessed: number;
  membersUpdated: number;
  unmatchedSponsors: string[];
  errors?: string[];
}

async function processSponsorHtml(
  tx: Prisma.TransactionClient,
  chapterId: string,
  htmlContent: string,
  reportMonth: string,
  userId: string | null
): Promise<SponsorImportResult> {
  // Parse the HTML content
  const parseResult = parseHtmlSponsorReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      sponsorsProcessed: 0,
      membersUpdated: 0,
      unmatchedSponsors: [],
      errors: [parseResult.error || "Failed to parse HTML content"],
    };
  }

  const sponsorData = parseResult.data;

  // Do not clear existing rolling metrics for an empty/unrecognized extraction,
  // including a parser implementation that returns success with no sponsor rows.
  if (sponsorData.aggregatedByMember.length === 0) {
    return {
      success: false,
      sponsorsProcessed: 0,
      membersUpdated: 0,
      unmatchedSponsors: [],
      errors: ["No recognized sponsor groups in the report"],
    };
  }

  for (const aggregate of sponsorData.aggregatedByMember) {
    if (parseRetainedLifetimeSponsorship({ lifetimeSponsorships: aggregate.totalSponsored }) === null) {
      return {
        success: false,
        sponsorsProcessed: sponsorData.aggregatedByMember.length,
        membersUpdated: 0,
        unmatchedSponsors: [],
        errors: ["The sponsor report contains an invalid lifetime sponsorship total."],
      };
    }
  }

  const chapter = await tx.chapter.findUnique({
    where: { id: chapterId },
    select: {
      name: true,
      bniCredential: { select: { bniConnectChapterName: true } },
    },
  });
  if (!chapter) {
    return {
      success: false,
      sponsorsProcessed: 0,
      membersUpdated: 0,
      unmatchedSponsors: [],
      errors: [`Chapter not found: ${chapterId}`],
    };
  }

  const expectedChapterName = resolveBniConnectChapterName(
    chapter.name,
    chapter.bniCredential?.bniConnectChapterName
  );
  const chapterValidation = validateChapterName(
    sponsorData.metadata.chapterName,
    expectedChapterName
  );
  if (!chapterValidation.isValid) {
    return {
      success: false,
      sponsorsProcessed: 0,
      membersUpdated: 0,
      unmatchedSponsors: [],
      errors: chapterValidation.errors.map((e) => e.message),
    };
  }

  // Get chapter members for matching
  const members = await tx.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);

  // Rolling 6-month scoring window — same set the calculator uses.
  const rollingMonths = getRolling6Months(reportMonth);

  // Parse applicationDate from individual records (DD/MM/YYYY or DD/MM/YY).
  function parseAppDate(dateStr: string): Date | null {
    const match = dateStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (!match) return null;
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    let year = parseInt(match[3], 10);
    if (year < 100) year += 2000;
    return new Date(year, month, day);
  }

  function appDateToYearMonth(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  // Build per-sponsor counts:
  // - lifetime  (for rawRowData.lifetimeSponsorships, used by PPT)
  // - per-month (for the sponsorships integer, summed by the calculator)
  const sponsorLifetime = new Map<string, number>();
  const sponsorPerMonth = new Map<string, Map<string, number>>(); // sponsor → (month → count)

  for (const agg of sponsorData.aggregatedByMember) {
    sponsorLifetime.set(normalizeName(agg.sponsorName), agg.totalSponsored);
  }

  for (const record of sponsorData.records) {
    const appDate = parseAppDate(record.applicationDate || "");
    if (!appDate) continue;
    const ym = appDateToYearMonth(appDate);
    if (!rollingMonths.includes(ym)) continue;
    const key = normalizeName(record.sponsorName);
    if (!sponsorPerMonth.has(key)) sponsorPerMonth.set(key, new Map());
    const inner = sponsorPerMonth.get(key)!;
    inner.set(ym, (inner.get(ym) ?? 0) + 1);
  }

  // Step 1 — wipe stale `sponsorships` across the rolling window for the whole
  // chapter. Self-heals members whose count is wrong from prior buggy runs.
  await tx.rawActivityData.updateMany({
    where: {
      chapterId,
      reportMonth: { in: rollingMonths },
      reportType: "MONTHLY",
    },
    data: { sponsorships: 0 },
  });

  // Step 2 — for each matched sponsor, write per-month counts.
  let membersUpdated = 0;
  const unmatchedSponsors: string[] = [];

  for (const [normalizedName, lifetimeCount] of sponsorLifetime.entries()) {
    const sponsorName =
      sponsorData.aggregatedByMember.find(
        (a) => normalizeName(a.sponsorName) === normalizedName
      )?.sponsorName || normalizedName;

    const matchResult = matcher.matchName(sponsorName);

    if (!matchResult.memberId) {
      unmatchedSponsors.push(sponsorName);
      continue;
    }

    const monthCounts = sponsorPerMonth.get(normalizedName);
    if (monthCounts) {
      for (const [month, count] of monthCounts.entries()) {
        const monthRow = await tx.rawActivityData.findFirst({
          where: {
            memberId: matchResult.memberId,
            reportMonth: month,
            reportType: "MONTHLY",
          },
          select: { id: true },
        });

        if (monthRow) {
          await tx.rawActivityData.update({
            where: { id: monthRow.id },
            data: { sponsorships: count },
          });
        } else {
          await tx.rawActivityData.create({
            data: {
              memberId: matchResult.memberId,
              chapterId,
              reportMonth: month,
              reportType: "MONTHLY",
              attendanceRate: new Prisma.Decimal(0),
              attendanceCount: 0,
              totalMeetings: 0,
              referralsGiven: 0,
              referralsReceived: 0,
              oneToOnes: 0,
              weeksInPeriod: 4,
              ceus: new Prisma.Decimal(0),
              visitorsInvited: 0,
              tyfcbValue: new Prisma.Decimal(0),
              sponsorships: count,
              source: ImportSource.BNI_AUTOMATION,
              importedBy: resolveImportUser(userId),
              rawRowData: month === reportMonth ? { lifetimeSponsorships: lifetimeCount } : {},
            },
          });
        }
      }
    }

    // lifetimeSponsorships in rawRowData (for PPT generation, unaffected by the scoring fix).
    const existing = await tx.rawActivityData.findFirst({
      where: { memberId: matchResult.memberId, reportMonth, reportType: "MONTHLY" },
      select: { id: true, rawRowData: true },
    });
    if (existing) {
      const currentRaw = existing.rawRowData !== null &&
        typeof existing.rawRowData === "object" &&
        !Array.isArray(existing.rawRowData)
        ? existing.rawRowData as Record<string, unknown>
        : null;
      const hasStoredLifetime = currentRaw !== null &&
        Object.prototype.hasOwnProperty.call(currentRaw, "lifetimeSponsorships");
      const storedLifetime = parseRetainedLifetimeSponsorship(currentRaw);
      const canAdvanceLifetime = existing.rawRowData === null || (
        currentRaw !== null && (
          !hasStoredLifetime ||
          currentRaw.lifetimeSponsorships === null ||
          (storedLifetime !== null && storedLifetime <= lifetimeCount)
        )
      );

      if (canAdvanceLifetime) {
        await tx.rawActivityData.updateMany({
          where: {
            id: existing.id,
            rawRowData: { equals: existing.rawRowData === null ? Prisma.AnyNull : existing.rawRowData },
          },
          data: {
            rawRowData: { ...(currentRaw ?? {}), lifetimeSponsorships: lifetimeCount },
          },
        });
      }
    } else {
      await tx.rawActivityData.create({
        data: {
          memberId: matchResult.memberId,
          chapterId,
          reportMonth,
          reportType: "MONTHLY",
          attendanceRate: new Prisma.Decimal(0),
          attendanceCount: 0,
          totalMeetings: 0,
          referralsGiven: 0,
          referralsReceived: 0,
          oneToOnes: 0,
          weeksInPeriod: 4,
          ceus: new Prisma.Decimal(0),
          visitorsInvited: 0,
          tyfcbValue: new Prisma.Decimal(0),
          sponsorships: monthCounts?.get(reportMonth) ?? 0,
          source: ImportSource.BNI_AUTOMATION,
          importedBy: resolveImportUser(userId),
          rawRowData: { lifetimeSponsorships: lifetimeCount },
        },
      });
    }

    membersUpdated++;
  }

  return {
    success: true,
    sponsorsProcessed: sponsorData.aggregatedByMember.length,
    membersUpdated,
    unmatchedSponsors,
  };
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

interface SlipsAuditImportResult {
  success: boolean;
  meetingDate: string | null;
  meetingMonth: string;
  membersInReport: number;
  membersMatched: number;
  membersCreated: number;
  activatedCount: number;
  deactivatedCount: number;
  errors?: string[];
  alerts?: ReturnType<typeof rosterReviewAlerts>;
}

async function processSlipsAuditHtml(
  tx: Prisma.TransactionClient,
  chapterId: string,
  htmlContent: string,
  fallbackMonth: string,
  userId: string | null
): Promise<SlipsAuditImportResult> {
  // Parse the HTML — the existing PALMS parser handles Slips Audit format too
  const parseResult = parseHtmlPalmsReport(htmlContent);

  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      meetingDate: null,
      meetingMonth: fallbackMonth,
      membersInReport: 0,
      membersMatched: 0,
      membersCreated: 0,
      activatedCount: 0,
      deactivatedCount: 0,
      errors: [parseResult.error || "Failed to parse Slips Audit HTML"],
    };
  }

  const slipsData = parseResult.data;

  await tx.$executeRaw(Prisma.sql`SELECT 1 FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);

  const chapter = await tx.chapter.findUnique({ where: { id: chapterId },
    select: { name: true, bniCredential: { select: { bniConnectChapterName: true } } } });
  if (!chapter) throw new InternalBniSubmissionConflictError(`Chapter not found: ${chapterId}`);
  const chapterValidation = validateSlipsChapterName(slipsData.metadata.chapterName,
    resolveBniConnectChapterName(chapter.name, chapter.bniCredential?.bniConnectChapterName));
  if (!chapterValidation.isValid) {
    // Throw inside the claim transaction so even job/history receipts stay unchanged.
    throw new InternalBniSubmissionConflictError(chapterValidation.errors.map(error => error.message).join("; "));
  }

  // Extract meeting date from metadata (dateFrom = meeting date for Slips Audit)
  const meetingDate = slipsData.metadata?.dateFrom || null;
  const meetingMonth = meetingDate && /^\d{4}-\d{2}/.test(meetingDate)
    ? meetingDate.substring(0, 7) // "2026-04-01" → "2026-04"
    : fallbackMonth;

  // Match against ALL members (not just active) since slips audit defines the active roster
  const allMembers = await tx.member.findMany({
    where: { chapterId },
    select: { id: true, firstName: true, lastName: true, status: true, waitingForBni: true, removedByAdminAt: true },
  });

  const slipsMatch = matchRosterNames(allMembers, slipsData.members);

  // Auto-create members for unmatched names
  let membersCreated = 0;
  for (const unmatched of slipsMatch.unmatched) {
    if (unmatched.resolution === "ambiguous") continue;
    const row = slipsData.members.find(
      (m) => rosterName(m.fullName) === rosterName(unmatched.inputName)
    );
    if (!row || !row.firstName) continue;

    // Established email adoption is retained; waiting identities require an exact name.
    const email = `${normalizeName(row.firstName)}.${normalizeName(row.lastName || "unknown")}@kronos.bni`.replace(/\s+/g, "");
    const existingByEmail = await tx.member.findUnique({
      where: { chapterId_email: { chapterId, email } },
      select: { id: true, firstName: true, lastName: true, waitingForBni: true },
    });

    let resolvedMemberId: string;
    if (existingByEmail) {
      if (existingByEmail.waitingForBni && rosterName(`${existingByEmail.firstName} ${existingByEmail.lastName}`) !== rosterName(row.fullName)) {
        unmatched.suggestions = [{ memberId: existingByEmail.id,
          memberName: `${existingByEmail.firstName} ${existingByEmail.lastName}`, score: 0 }];
        continue;
      }
      resolvedMemberId = existingByEmail.id;
      console.warn(
        `[AUTO-CREATE] Adopted existing member for "${row.fullName}" via email ` +
          `${email} (stored name: ${existingByEmail.firstName} ${existingByEmail.lastName})`
      );
    } else {
      const newMember = await tx.member.create({
        data: {
          chapterId,
          firstName: titleCaseName(row.firstName),
          lastName: titleCaseName(row.lastName || ""),
          email,
          company: "TBD",
          category: "TBD",
          joinDate: new Date(`${meetingMonth}-01`),
          status: "ACTIVE",
        },
      });
      resolvedMemberId = newMember.id;
      membersCreated++;
    }

    slipsMatch.matched.push({
      inputName: unmatched.inputName,
      memberId: resolvedMemberId,
      memberName: `${row.firstName} ${row.lastName}`.trim(),
      confidence: "exact",
      score: 100,
    });
  }

  // Collect matched member IDs — these are the active roster
  const matchedMemberIds = new Set<string>();
  for (const match of slipsMatch.matched) {
    if (match.memberId) {
      matchedMemberIds.add(match.memberId);
    }
  }

  // Sync member statuses: report members → ACTIVE, others → INACTIVE
  let activatedCount = 0;
  let deactivatedCount = 0;

  // GUARD: If the report matched fewer than 50% of current active members,
  // the report is likely bad (e.g., BNI Connect returned "No Matching Records Found").
  // Skip deactivation to prevent mass data loss.
  const currentActiveCount = allMembers.filter((m) => m.status === "ACTIVE" && !m.waitingForBni).length;
  const matchedActiveCount = allMembers.filter(
    (m) => m.status === "ACTIVE" && !m.waitingForBni && matchedMemberIds.has(m.id)
  ).length;
  const unresolved = slipsMatch.unmatched.filter(match => !slipsMatch.matched.some(resolved => resolved.inputName === match.inputName));
  const reviewRecords = await rosterReviewRecords(tx, chapterId, "SLIPS_AUDIT_", slipsMatch);
  const skipDeactivation = unresolved.length > 0 || shouldSkipDeactivation(currentActiveCount, matchedActiveCount);

  if (unresolved.length) {
    console.warn(`[ROSTER_REVIEW] ${unresolved.length} unresolved BNI names. ALL member deactivation skipped; chapter admin review required.`);
  } else if (skipDeactivation) {
    console.warn(
      `[GUARD] Report matched only ${matchedActiveCount}/${currentActiveCount} active members. ` +
      `Skipping deactivation to prevent mass data loss. Report may be invalid.`
    );
  }

  for (const member of allMembers) {
    const transition = await syncRosterMember(tx, member, {
      chapterId, isMatched: matchedMemberIds.has(member.id), skipDeactivation,
    });
    if (transition === "activated") activatedCount++;
    if (transition === "deactivated") deactivatedCount++;
  }

  // Create import batch
  const importBatch = await tx.importBatch.create({
    data: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: meetingMonth,
      fileName: `SLIPS_AUDIT_${meetingDate || meetingMonth}.html`,
      rowsTotal: slipsData.members.length,
      rowsSuccessful: slipsMatch.matched.length,
      rowsFailed: unresolved.length,
      errors: reviewRecords.length ? reviewRecords : undefined,
      importedBy: resolveImportUser(userId),
    },
  });

  // Slip status drives whether we cache it as a "live" slipsDraft.
  // - Draft (or unknown): in-progress data; cache as slipsDraft so the next
  //   PALMS scrape can layer it on top until BNI locks the meeting.
  // - Complete: BNI has already locked this meeting. PALMS owns it. Clear
  //   any cached slipsDraft for matched members so we don't double-count.
  const slipStatus = slipsData.metadata?.status;
  const isCompleteStatus = slipStatus === "Complete";

  // Upsert attendance data for matched members
  for (const match of slipsMatch.matched) {
    if (!match.memberId) continue;

    const row = slipsData.members.find(
      (m) => rosterName(m.fullName) === rosterName(match.inputName)
    );
    if (!row) continue;

    // For Complete-status slips: clear any cached slipsDraft for this
    // member-month and skip the merge — PALMS now owns the data.
    if (isCompleteStatus) {
      const existing = await tx.rawActivityData.findUnique({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth: meetingMonth,
            reportType: "MONTHLY",
          },
        },
        select: { id: true, rawRowData: true },
      });
      if (existing?.rawRowData) {
        const raw = existing.rawRowData as Record<string, unknown>;
        if ("slipsDraft" in raw && raw.slipsDraft !== null) {
          const cleared = { ...raw, slipsDraft: null };
          await tx.rawActivityData.update({
            where: { id: existing.id },
            data: { rawRowData: cleared as unknown as Prisma.InputJsonValue },
          });
        }
      }
      continue;
    }

    // Slips Draft: single meeting data (P/A/L/M/S = 0 or 1).
    // Medical (M) counts toward attended — matches PALMS aggregation.
    const attended =
      row.presentCount +
      row.lateCount +
      row.medicalCount +
      row.substituteCount;
    const referralsGiven = row.referralsGivenInside + row.referralsGivenOutside;
    const referralsReceived = row.referralsReceivedInside + row.referralsReceivedOutside;

    // Store slips draft values separately so they survive PALMS overwrites.
    // meetingDate enables the date-aware "PALMS has caught up" check at
    // PALMS-submit time (see aggregate.ts:palmsCoversSlipDate).
    const slipsDraft = {
      meetingDate: meetingDate,
      attendanceCount: attended,
      totalMeetings: 1,
      referralsGiven,
      referralsReceived,
      oneToOnes: row.oneToOnes,
      ceus: row.ceus,
      visitorsInvited: row.visitors,
      tyfcbValue: row.tyfcbValue,
    };

    // Read existing row to get PALMS base (if PALMS ran first)
    const existing = await tx.rawActivityData.findUnique({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth: meetingMonth,
          reportType: "MONTHLY",
        },
      },
    });

    // Extract PALMS base + preserve all existing keys (e.g., lifetimeSponsorships
    // set by SPONSOR) so we don't overwrite sibling data when we rewrite rawRowData.
    const existingRaw = (existing?.rawRowData as Record<string, unknown> | null) ?? {};
    const palmsBase = existingRaw.palmsBase
      ? (existingRaw.palmsBase as Record<string, number>)
      : null;

    if (palmsBase) {
      // PALMS already ran — write PALMS base + slips draft
      const finalAttendanceCount = palmsBase.attendanceCount + slipsDraft.attendanceCount;
      const finalTotalMeetings = palmsBase.totalMeetings + slipsDraft.totalMeetings;
      const finalAttendanceRate = finalTotalMeetings > 0
        ? (finalAttendanceCount / finalTotalMeetings) * 100 : 0;

      await tx.rawActivityData.update({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth: meetingMonth,
            reportType: "MONTHLY",
          },
        },
        data: {
          attendanceCount: finalAttendanceCount,
          totalMeetings: finalTotalMeetings,
          attendanceRate: new Prisma.Decimal(finalAttendanceRate),
          referralsGiven: palmsBase.referralsGiven + slipsDraft.referralsGiven,
          referralsReceived: palmsBase.referralsReceived + slipsDraft.referralsReceived,
          oneToOnes: palmsBase.oneToOnes + slipsDraft.oneToOnes,
          ceus: new Prisma.Decimal(palmsBase.ceus + slipsDraft.ceus),
          visitorsInvited: palmsBase.visitorsInvited + slipsDraft.visitorsInvited,
          tyfcbValue: new Prisma.Decimal(palmsBase.tyfcbValue + slipsDraft.tyfcbValue),
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: resolveImportUser(userId),
          rawRowData: { ...existingRaw, palmsBase, slipsDraft } as Prisma.InputJsonValue,
        },
      });
    } else if (existing) {
      // No palmsBase stored yet — existing row is raw PALMS data (legacy)
      // Treat existing values as PALMS base
      const legacyPalmsBase = {
        attendanceCount: existing.attendanceCount,
        totalMeetings: existing.totalMeetings,
        referralsGiven: existing.referralsGiven,
        referralsReceived: existing.referralsReceived,
        oneToOnes: existing.oneToOnes,
        ceus: Number(existing.ceus),
        visitorsInvited: existing.visitorsInvited,
        tyfcbValue: Number(existing.tyfcbValue),
      };

      const finalAttendanceCount = legacyPalmsBase.attendanceCount + slipsDraft.attendanceCount;
      const finalTotalMeetings = legacyPalmsBase.totalMeetings + slipsDraft.totalMeetings;
      const finalAttendanceRate = finalTotalMeetings > 0
        ? (finalAttendanceCount / finalTotalMeetings) * 100 : 0;

      await tx.rawActivityData.update({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth: meetingMonth,
            reportType: "MONTHLY",
          },
        },
        data: {
          attendanceCount: finalAttendanceCount,
          totalMeetings: finalTotalMeetings,
          attendanceRate: new Prisma.Decimal(finalAttendanceRate),
          referralsGiven: legacyPalmsBase.referralsGiven + slipsDraft.referralsGiven,
          referralsReceived: legacyPalmsBase.referralsReceived + slipsDraft.referralsReceived,
          oneToOnes: legacyPalmsBase.oneToOnes + slipsDraft.oneToOnes,
          ceus: new Prisma.Decimal(legacyPalmsBase.ceus + slipsDraft.ceus),
          visitorsInvited: legacyPalmsBase.visitorsInvited + slipsDraft.visitorsInvited,
          tyfcbValue: new Prisma.Decimal(legacyPalmsBase.tyfcbValue + slipsDraft.tyfcbValue),
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: resolveImportUser(userId),
          rawRowData: { ...existingRaw, palmsBase: legacyPalmsBase, slipsDraft } as Prisma.InputJsonValue,
        },
      });
    } else {
      // No PALMS data yet — SLIPS ran first, store slips-only for now
      const attendanceRate = attended > 0 ? 100 : 0;

      const retainedLifetime = await readRetainedLifetimeSponsorships(tx, {
        chapterId, memberId: match.memberId, reportMonth: meetingMonth,
      });
      await tx.rawActivityData.create({
        data: {
          memberId: match.memberId,
          chapterId,
          reportMonth: meetingMonth,
          reportType: "MONTHLY",
          attendanceRate: new Prisma.Decimal(attendanceRate),
          attendanceCount: attended,
          totalMeetings: 1,
          referralsGiven,
          referralsReceived,
          oneToOnes: row.oneToOnes,
          weeksInPeriod: 1,
          ceus: new Prisma.Decimal(row.ceus),
          visitorsInvited: row.visitors,
          tyfcbValue: new Prisma.Decimal(row.tyfcbValue),
          sponsorships: 0,
          source: ImportSource.BNI_AUTOMATION,
          importBatchId: importBatch.id,
          importedBy: resolveImportUser(userId),
          rawRowData: { ...retainedLifetime, slipsDraft } as Prisma.InputJsonValue,
        },
      });
    }

    // Persist a separate SLIPS_AUDIT row (raw weekly slip values only, not
    // merged with PALMS). slide_83/84/85/86 + rules-based-counts read from
    // reportType=SLIPS_AUDIT rows. Weekly re-imports within the same month
    // upsert; month rollover creates a new row. Visitors stay 0 in slip
    // transactions (users can manually edit slide_86).
    await tx.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth: meetingMonth,
          reportType: "SLIPS_AUDIT",
        },
      },
      create: {
        memberId: match.memberId,
        chapterId,
        reportMonth: meetingMonth,
        reportType: "SLIPS_AUDIT",
        attendanceRate: new Prisma.Decimal(0),
        attendanceCount: 0,
        totalMeetings: 0,
        referralsGiven,
        referralsReceived: 0,
        oneToOnes: row.oneToOnes,
        weeksInPeriod: 1,
        ceus: new Prisma.Decimal(row.ceus),
        visitorsInvited: row.visitors,
        tyfcbValue: new Prisma.Decimal(row.tyfcbValue),
        sponsorships: 0,
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: {
          slipsDateRange: slipsData.metadata
            ? { dateFrom: slipsData.metadata.dateFrom, dateTo: slipsData.metadata.dateTo }
            : null,
        } as Prisma.InputJsonValue,
      },
      update: {
        referralsGiven,
        oneToOnes: row.oneToOnes,
        ceus: new Prisma.Decimal(row.ceus),
        visitorsInvited: row.visitors,
        tyfcbValue: new Prisma.Decimal(row.tyfcbValue),
        source: ImportSource.BNI_AUTOMATION,
        importBatchId: importBatch.id,
        importedBy: resolveImportUser(userId),
        rawRowData: {
          slipsDateRange: slipsData.metadata
            ? { dateFrom: slipsData.metadata.dateFrom, dateTo: slipsData.metadata.dateTo }
            : null,
        } as Prisma.InputJsonValue,
      },
    });
  }

  return {
    success: true,
    meetingDate,
    meetingMonth,
    membersInReport: slipsData.members.length,
    membersMatched: slipsMatch.matched.length,
    membersCreated,
    activatedCount,
    deactivatedCount,
    errors: unresolved.length ? rosterReviewErrors(unresolved) : undefined,
    alerts: rosterReviewAlerts(unresolved),
  };
}

async function processVisitorHtml(
  chapterId: string,
  htmlContent: string,
  reportMonth: string,
  triggeredBy: string | null
): Promise<{ success: boolean; errors?: string[] }> {
  try {
    const parseResult = parseHtmlVisitorReport(htmlContent);
    if (!parseResult.success || !parseResult.data) {
      return { success: false, errors: [parseResult.error || "Failed to parse Visitor HTML"] };
    }

    const { records: visitors } = parseResult.data;
    if (visitors.length === 0) {
      return { success: true };
    }

    const matcher = await loadVisitorInviterMatcher(prisma, chapterId);
    const errors: string[] = [];

    // Process visitors in a transaction to avoid partial imports
    await prisma.$transaction(async (tx) => {
      for (const visitorRow of visitors) {
        // Parse date (handles both MM/DD/YYYY and DD/MM/YYYY)
        let visitDate = new Date(visitorRow.visitDate);
        if (isNaN(visitDate.getTime())) {
          // Fallback: try parsing DD/MM/YYYY or DD-MM-YYYY
          const parts = visitorRow.visitDate.split(/[\/\-]/);
          if (parts.length === 3) {
            // Assume parts are [DD, MM, YYYY]
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1; // 0-indexed
            let year = parseInt(parts[2], 10);
            if (year < 100) year += 2000;
            visitDate = new Date(year, month, day);
          }
        }
        
        if (isNaN(visitDate.getTime())) {
          errors.push(`Invalid date format for visitor ${visitorRow.visitorName}: ${visitorRow.visitDate}`);
          continue;
        }

        // Match invitedBy to a member
        let invitedById: string | null = null;
        if (visitorRow.invitedBy) {
          const matchResult = matcher.matchName(visitorRow.invitedBy);
          if (matchResult.confidence !== "no_match" && matchResult.memberId) {
            invitedById = matchResult.memberId;
          } else {
            // Note: Visitor will still be recorded but with null invitedById
            errors.push(`Could not match invitedBy '${visitorRow.invitedBy}' for visitor ${visitorRow.visitorName}`);
          }
        }

        // Upsert visitor record based on visitDate and visitorName
        // Since people can have the same name, we use chapterId, visitDate, and name to find duplicates
        const existingVisitor = await tx.visitor.findFirst({
          where: {
            chapterId,
            visitDate,
            name: visitorRow.visitorName,
          },
        });

        if (existingVisitor) {
          // Update missing fields
          await tx.visitor.update({
            where: { id: existingVisitor.id },
            data: {
              profession: visitorRow.profession || existingVisitor.profession,
              invitedById: invitedById || existingVisitor.invitedById,
              contactInfo: visitorRow.contactInfo || existingVisitor.contactInfo,
            },
          });
        } else {
          // Create new record
          await tx.visitor.create({
            data: {
              chapterId,
              visitDate,
              name: visitorRow.visitorName,
              profession: visitorRow.profession,
              invitedById,
              contactInfo: visitorRow.contactInfo,
            },
          });
        }
      }
    });

    return { success: true, errors: errors.length > 0 ? errors : undefined };
  } catch (error) {
    console.error("Error processing visitor html:", error);
    return {
      success: false,
      errors: [error instanceof Error ? error.message : "Unknown error processing visitor HTML"],
    };
  }
}
