/**
 * Internal BNI Fetch Submit Profile Data API Endpoint
 * POST /api/internal/bni-fetch/submit-profile
 *
 * Worker submits scraped Chapter Roster and Member Training HTML.
 * Parses both, merges by member name, and updates Member records.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { titleCaseName } from "@/lib/utils";

const WORKER_API_KEY = process.env.WORKER_API_KEY;

const submitSchema = z.object({
  jobId: z.string().uuid(),
  chapterId: z.string().uuid(),
  rosterHtml: z.string().optional(),
  trainingHtml: z.string().optional(),
  workerId: z.string().optional(),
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

    if (name) {
      members.push({ name, classification, company, phone });
    }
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

    // Extract email from mailto link
    const mailtoMatch = rowHtml.match(/mailto:([^"]+)"/i);
    const email = mailtoMatch ? mailtoMatch[1].trim() : cleanText(cells[6]);

    if (name && !memberMap.has(name)) {
      memberMap.set(name, { name, joinDate, phone, email });
    }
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
    if (linkMatch) {
      cells.push(linkMatch[1].trim());
    } else {
      cells.push(
        cellHtml
          .replace(/<[^>]+>/g, "")
          .replace(/&nbsp;/g, " ")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .trim()
      );
    }
  }

  return cells;
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

/**
 * Parse join date from format DD/MM/YY to ISO date
 */
function parseJoinDate(dateStr: string): Date | null {
  // Format: DD/MM/YY (e.g., "01/10/25" or "01/04/19")
  const match = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{2,4})$/);
  if (!match) return null;

  const [, day, month, yearStr] = match;
  let year = parseInt(yearStr, 10);

  // Handle 2-digit year: 00-49 → 2000s, 50-99 → 1900s
  if (year < 100) {
    year = year < 50 ? 2000 + year : 1900 + year;
  }

  const date = new Date(year, parseInt(month, 10) - 1, parseInt(day, 10));
  return isNaN(date.getTime()) ? null : date;
}

/**
 * Normalize name for matching: lowercase, trim, collapse spaces, remove &nbsp;
 */
function normalizeName(name: string): string {
  return name
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get("x-api-key");
    if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = submitSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { jobId, chapterId, rosterHtml, trainingHtml } = result.data;

    // Parse both reports
    const rosterMembers = rosterHtml ? parseRosterHtml(rosterHtml) : [];
    const trainingMembers = trainingHtml ? parseTrainingHtml(trainingHtml) : [];

    console.log(`[submit-profile] Parsed ${rosterMembers.length} roster members, ${trainingMembers.length} training members`);

    // Merge by name
    const merged = new Map<string, {
      name: string;
      company?: string;
      category?: string;
      phone?: string;
      email?: string;
      joinDate?: string;
    }>();

    for (const m of rosterMembers) {
      merged.set(normalizeName(m.name), {
        name: m.name,
        company: m.company,
        category: m.classification,
        phone: m.phone,
      });
    }

    for (const m of trainingMembers) {
      const key = normalizeName(m.name);
      const existing = merged.get(key);
      if (existing) {
        existing.email = m.email;
        existing.joinDate = m.joinDate;
        if (!existing.phone) existing.phone = m.phone;
      } else {
        merged.set(key, {
          name: m.name,
          email: m.email,
          joinDate: m.joinDate,
          phone: m.phone,
        });
      }
    }

    // Fetch all members for this chapter
    const dbMembers = await prisma.member.findMany({
      where: { chapterId },
      select: { id: true, firstName: true, lastName: true },
    });

    // Build a name → id lookup
    const memberLookup = new Map<string, string>();
    for (const m of dbMembers) {
      const fullName = `${m.firstName} ${m.lastName}`.trim();
      memberLookup.set(normalizeName(fullName), m.id);
    }

    // Update members
    let updated = 0;
    let created = 0;
    let notFound = 0;
    const notFoundNames: string[] = [];

    for (const [normalizedName, data] of merged) {
      let memberId = memberLookup.get(normalizedName);

      if (!memberId) {
        const nameParts = data.name.split(" ");
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ") || "";

        if (!firstName) {
          notFound++;
          notFoundNames.push(data.name);
          continue;
        }

        // Roster/training gives us a real email when available; otherwise
        // fall back to the same synthetic-email convention the PALMS/SLIPS_AUDIT
        // auto-create paths already use, so chapterId+email stays unique.
        const email =
          data.email ||
          `${normalizeName(firstName)}.${normalizeName(lastName || "unknown")}@kronos.bni`.replace(/\s+/g, "");

        // Adopt-by-email: a PALMS/SLIPS_AUDIT auto-create earlier in the same
        // job may have already created this person under a name that didn't
        // exact-match here. Reuse that row instead of crashing on the
        // (chapterId, email) unique constraint.
        const existingByEmail = await prisma.member.findUnique({
          where: { chapterId_email: { chapterId, email } },
          select: { id: true },
        });

        if (existingByEmail) {
          memberId = existingByEmail.id;
        } else {
          const parsedJoinDate = data.joinDate ? parseJoinDate(data.joinDate) : null;
          const newMember = await prisma.member.create({
            data: {
              chapterId,
              firstName: titleCaseName(firstName),
              lastName: titleCaseName(lastName),
              email,
              company: data.company || "TBD",
              category: data.category || "TBD",
              joinDate: parsedJoinDate || new Date(),
              status: "ACTIVE",
            },
          });
          memberId = newMember.id;
        }

        created++;
        memberLookup.set(normalizedName, memberId);
      }

      // Build update payload — only update non-empty values
      const memberUpdate: Record<string, unknown> = {};
      if (data.company) memberUpdate.company = data.company;
      if (data.category) memberUpdate.category = data.category;
      if (data.email) memberUpdate.email = data.email;
      if (data.joinDate) {
        const parsed = parseJoinDate(data.joinDate);
        if (parsed) memberUpdate.joinDate = parsed;
      }

      if (Object.keys(memberUpdate).length > 0) {
        await prisma.member.update({
          where: { id: memberId },
          data: memberUpdate,
        });
        updated++;
      }

      // Upsert MemberProfile with phone, email, category from BNI Connect
      const profileUpdate: Record<string, unknown> = {};
      if (data.phone) profileUpdate.phoneNumber = data.phone;
      if (data.email) profileUpdate.email = data.email;
      if (data.category) profileUpdate.bniCategory = data.category;

      if (Object.keys(profileUpdate).length > 0) {
        const nameParts = data.name.split(" ");
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ") || "";

        await prisma.memberProfile.upsert({
          where: { memberId },
          create: {
            memberId,
            // Normalize display names on create — user convention applies even for BNI-sourced data.
            displayFirstName: titleCaseName(firstName),
            displayLastName: titleCaseName(lastName),
            phoneNumber: data.phone || null,
            email: data.email || null,
            bniCategory: data.category || null,
          },
          update: profileUpdate,
        });
      }
    }

    console.log(`[submit-profile] Created ${created} members, updated ${updated} members, ${notFound} not found`);
    if (notFoundNames.length > 0) {
      console.log(`[submit-profile] Not found: ${notFoundNames.join(", ")}`);
    }

    // Update fetch history
    await prisma.bniFetchHistory.create({
      data: {
        chapterId,
        jobId,
        reportType: "CHAPTER_ROSTER",
        reportMonth: new Date().toISOString().slice(0, 7),
        success: true,
        recordsFound: merged.size,
        recordsImported: updated,
        startedAt: new Date(),
        completedAt: new Date(),
        metadata: {
          rosterCount: rosterMembers.length,
          trainingCount: trainingMembers.length,
          mergedCount: merged.size,
          createdCount: created,
          updatedCount: updated,
          notFoundCount: notFound,
          notFoundNames,
        },
      },
    });

    return NextResponse.json({
      success: true,
      created,
      updated,
      notFound,
      notFoundNames,
      total: merged.size,
    });
  } catch (error) {
    console.error("[submit-profile] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
