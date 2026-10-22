/**
 * Internal BNI Fetch Submit Profile Data API Endpoint
 * POST /api/internal/bni-fetch/submit-profile
 *
 * A worker may refresh existing approved profiles only while it holds the
 * persisted BniFetchJob processing lease. Public profile drafts and pending
 * submissions are deliberately outside this worker-only path.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  isInternalBniSubmissionError,
  withClaimedBniSubmission,
} from "@/lib/internal-bni-fetch-job-claim";
import {
  appendProfileRevision,
  buildPreservationEnvelope,
} from "@/lib/profile-preservation";

const WORKER_API_KEY = process.env.WORKER_API_KEY;

const submitSchema = z.object({
  jobId: z.string().uuid(),
  chapterId: z.string().uuid(),
  rosterHtml: z.string().optional(),
  trainingHtml: z.string().optional(),
  workerId: z.string().trim().min(1),
  // Validated for new writes by the claim helper, after accepted-receipt replay.
  claim: z.unknown().optional(),
}).refine((value) => Boolean(value.rosterHtml || value.trainingHtml), {
  message: "At least one BNI profile report is required.",
});

interface RosterRow {
  name: string;
  classification: string;
  company: string;
  phone: string;
}

interface TrainingRow {
  name: string;
  joinDate: string;
  phone: string;
  email: string;
}

type BniProfileRow = {
  name: string;
  company?: string;
  category?: string;
  phone?: string;
  email?: string;
  joinDate?: string;
};

function parseRosterHtml(html: string): RosterRow[] {
  const members: RosterRow[] = [];
  const rowRegex = /<tr[^>]*valign="top"[^>]*align="left"[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null) {
    const rowHtml = match[1];
    if (!rowHtml.includes('colspan="2"')) continue;
    const cells = extractCells(rowHtml);
    if (cells.length < 4) continue;
    const name = cleanText(cells[0]);
    const classification = cleanText(cells[1]);
    const company = cleanText(cells[2]);
    const phone = cleanText(cells[3]);
    if (name) members.push({ name, classification, company, phone });
  }

  return members;
}

function parseTrainingHtml(html: string): TrainingRow[] {
  const memberMap = new Map<string, TrainingRow>();
  const rowRegex = /<tr[^>]*valign="top"[^>]*align="left"[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null) {
    const rowHtml = match[1];
    if (!rowHtml.includes('colspan="2"')) continue;
    const cells = extractCells(rowHtml);
    if (cells.length < 7) continue;
    const name = cleanText(cells[0]);
    const joinDate = cleanText(cells[4]);
    const phone = cleanText(cells[5]);
    const mailtoMatch = rowHtml.match(/mailto:([^"\s>]+)/i);
    const email = mailtoMatch ? mailtoMatch[1].trim() : cleanText(cells[6]);
    if (name && !memberMap.has(name)) memberMap.set(name, { name, joinDate, phone, email });
  }

  return Array.from(memberMap.values());
}

function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  let tdMatch: RegExpExecArray | null;
  while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
    const cellHtml = tdMatch[1];
    const linkMatch = cellHtml.match(/<a[^>]*>([^<]*)<\/a>/i);
    cells.push(linkMatch
      ? linkMatch[1].trim()
      : cellHtml
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim());
  }
  return cells;
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

function parseJoinDate(dateStr: string): Date | null {
  const match = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{2,4})$/);
  if (!match) return null;
  const [, day, month, yearStr] = match;
  let year = parseInt(yearStr, 10);
  if (year < 100) year = year < 50 ? 2000 + year : 1900 + year;
  const monthNumber = parseInt(month, 10);
  const dayNumber = parseInt(day, 10);
  const date = new Date(year, monthNumber - 1, dayNumber);
  if (
    isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== monthNumber - 1 ||
    date.getDate() !== dayNumber
  ) return null;
  return date;
}

function normalizeName(name: string): string {
  return name.replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function mergeReports(rosterMembers: RosterRow[], trainingMembers: TrainingRow[]): Map<string, BniProfileRow> {
  const merged = new Map<string, BniProfileRow>();
  for (const member of rosterMembers) {
    merged.set(normalizeName(member.name), {
      name: member.name,
      company: member.company,
      category: member.classification,
      phone: member.phone,
    });
  }
  for (const member of trainingMembers) {
    const key = normalizeName(member.name);
    const existing = merged.get(key);
    if (existing) {
      existing.email = member.email;
      existing.joinDate = member.joinDate;
      if (!existing.phone) existing.phone = member.phone;
      continue;
    }
    merged.set(key, { name: member.name, email: member.email, joinDate: member.joinDate, phone: member.phone });
  }
  return merged;
}

export function calculateTenureMonths(joinDate: Date, reportMonth?: string | null): number {
  let refYear: number;
  let refMonth: number;
  if (reportMonth && /^\d{4}-\d{2}$/.test(reportMonth)) {
    const [y, m] = reportMonth.split("-").map(Number);
    refYear = y;
    refMonth = m;
  } else {
    const now = new Date();
    refYear = now.getFullYear();
    refMonth = now.getMonth() + 1;
  }
  const joinYear = joinDate.getFullYear();
  const joinMonth = joinDate.getMonth() + 1;
  const elapsed = (refYear - joinYear) * 12 + (refMonth - joinMonth);
  return elapsed > 0 ? elapsed : 0;
}

type BniProfileUpdate = {
  companyName?: string;
  phoneNumber?: string;
  email?: string;
  bniCategory?: string;
  joinDate?: Date;
};

function profileUpdateFor(data: BniProfileRow): BniProfileUpdate {
  const update: BniProfileUpdate = {};
  if (data.company) update.companyName = data.company;
  if (data.phone) update.phoneNumber = data.phone;
  if (data.email) update.email = data.email;
  if (data.category) update.bniCategory = data.category;
  const joinDate = data.joinDate ? parseJoinDate(data.joinDate) : null;
  if (joinDate) update.joinDate = joinDate;
  return update;
}

function preservationRevision(profile: { updatedAt: Date } | null): number {
  return profile ? Math.floor(profile.updatedAt.getTime()) : 0;
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get("x-api-key");
    if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = submitSchema.safeParse(await request.json());
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input", details: result.error.flatten() }, { status: 400 });
    }

    const { jobId, chapterId, rosterHtml, trainingHtml, workerId, claim } = result.data;
    const rosterMembers = rosterHtml ? parseRosterHtml(rosterHtml) : [];
    const trainingMembers = trainingHtml ? parseTrainingHtml(trainingHtml) : [];
    const merged = mergeReports(rosterMembers, trainingMembers);
    const expectedReportTypes = [
      ...(rosterHtml ? ["CHAPTER_ROSTER" as const] : []),
      ...(trainingHtml ? ["MEMBER_TRAINING" as const] : []),
    ];

    const accepted = await withClaimedBniSubmission({
      jobId,
      workerId,
      claim,
      reportType: "PROFILE_SYNC",
      expectedReportTypes,
      requestedChapterId: chapterId,
      payload: { rosterHtml: rosterHtml ?? null, trainingHtml: trainingHtml ?? null },
    }, async ({ tx, job }) => {
      const dbMembers = await tx.member.findMany({
        where: { chapterId: job.chapterId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          bniConnectId: true,
          status: true,
          isArchived: true,
          company: true,
          category: true,
          phone: true,
          joinDate: true,
          bniTotalMonths: true,
        },
      });
      // Match against current members only (ACTIVE or ON_LEAVE, not archived).
      // INACTIVE or archived records sharing a name or email are never matched or written to.
      const activeMembers = dbMembers.filter(
        (m) => (m.status ?? "ACTIVE") !== "INACTIVE" && !m.isArchived,
      );
      const byEmail = new Map<string, typeof activeMembers[number]>();
      const byExactName = new Map<string, typeof activeMembers>();
      for (const member of activeMembers) {
        if (member.email) byEmail.set(normalizeEmail(member.email), member);
        const key = normalizeName(`${member.firstName} ${member.lastName}`);
        byExactName.set(key, [...(byExactName.get(key) ?? []), member]);
      }

      let refreshed = 0;
      let skippedUnknown = 0;
      let skippedAmbiguous = 0;
      let skippedNoData = 0;
      for (const [name, data] of merged) {
        const emailMatch = data.email ? byEmail.get(normalizeEmail(data.email)) : undefined;
        const nameMatches = byExactName.get(name) ?? [];
        // If an ACTIVE and an ON_LEAVE record share a name, the single ACTIVE one wins.
        const activeNameMatches = nameMatches.filter((m) => (m.status ?? "ACTIVE") === "ACTIVE");
        const member = emailMatch ??
          (nameMatches.length === 1 ? nameMatches[0]
            : activeNameMatches.length === 1 ? activeNameMatches[0] : undefined);
        if (!member) {
          if (nameMatches.length > 1) skippedAmbiguous++;
          else skippedUnknown++;
          continue;
        }

        const profileUpdate = profileUpdateFor(data);
        if (Object.keys(profileUpdate).length === 0) {
          skippedNoData++;
          continue;
        }

        // Fill gaps on the Member record from the BNI report. Existing real values are
        // never overwritten, and phone is never touched here.
        const isBlank = (v: string | null | undefined) => !v || v.trim() === "" || v.trim().toUpperCase() === "TBD";
        const memberUpdate: {
          company?: string;
          category?: string;
          joinDate?: Date;
          bniTotalMonths?: number;
        } = {};
        if (data.company && isBlank(member.company)) memberUpdate.company = data.company;
        if (data.category && isBlank(member.category)) memberUpdate.category = data.category;
        const parsedJoin = data.joinDate ? parseJoinDate(data.joinDate) : null;
        if (parsedJoin) {
          if (!member.joinDate) memberUpdate.joinDate = parsedJoin;
          if (member.bniTotalMonths == null) {
            memberUpdate.bniTotalMonths = calculateTenureMonths(parsedJoin, job.reportMonth);
          }
        }
        if (Object.keys(memberUpdate).length > 0 && typeof tx.member?.update === "function") {
          await tx.member.update({
            where: { id: member.id },
            data: memberUpdate,
          });
        }

        const before = await tx.memberProfile.findUnique({ where: { memberId: member.id } });
        await appendProfileRevision(tx, {
          chapterId: job.chapterId,
          memberId: member.id,
          sourceEvent: "worker.bni_profile_refresh.before",
          envelope: buildPreservationEnvelope({
            entityKind: "PROFILE",
            entityId: before?.id ?? member.id,
            revision: preservationRevision(before),
            requestId: `bni-worker:${job.id}:PROFILE_SYNC:${member.id}:before`,
            payload: { memberId: member.id, profile: before },
          }),
          triggeredBy: job.triggeredBy,
        });

        const after = await tx.memberProfile.upsert({
          where: { memberId: member.id },
          create: {
            memberId: member.id,
            displayFirstName: member.firstName,
            displayLastName: member.lastName,
            ...profileUpdate,
          },
          update: profileUpdate,
        });
        await appendProfileRevision(tx, {
          chapterId: job.chapterId,
          memberId: member.id,
          sourceEvent: "worker.bni_profile_refresh.after",
          envelope: buildPreservationEnvelope({
            entityKind: "PROFILE",
            entityId: after.id,
            revision: preservationRevision(after),
            requestId: `bni-worker:${job.id}:PROFILE_SYNC:${member.id}:after`,
            payload: { memberId: member.id, profile: after },
          }),
          triggeredBy: job.triggeredBy,
        });
        refreshed++;
      }

      const receipt = {
        acceptedReportTypes: expectedReportTypes,
        refreshed,
        skippedUnknown,
        skippedAmbiguous,
        skippedNoData,
        total: merged.size,
        rosterCount: rosterMembers.length,
        trainingCount: trainingMembers.length,
      };
      // Each submitted type needs durable acceptance in this same transaction
      // as the profile changes and PROFILE_SYNC receipt. Worker scrape history
      // finalization and delivery of the HTTP response can both fail later.
      for (const reportType of expectedReportTypes) {
        await tx.bniFetchHistory.create({ data: {
          chapterId: job.chapterId,
          jobId: job.id,
          reportType,
          reportMonth: job.reportMonth ?? new Date().toISOString().slice(0, 7),
          success: true,
          recordsFound: merged.size,
          recordsImported: refreshed,
          startedAt: new Date(),
          completedAt: new Date(),
          metadata: receipt,
        } });
      }
      return receipt;
    });

    return NextResponse.json({ success: true, replayed: accepted.replayed, ...accepted.result });
  } catch (error) {
    if (isInternalBniSubmissionError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[submit-profile] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
}
