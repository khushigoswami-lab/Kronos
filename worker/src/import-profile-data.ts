/**
 * One-time import: Update Kronos members with profile data from member-data.json
 *
 * Run: cd worker && npx tsx src/import-profile-data.ts
 *
 * Uses the production DB via SSH tunnel or local DB.
 * Set DATABASE_URL env var before running.
 */

import { readFileSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const CHAPTER_ID = "612ceca3-d861-473f-981e-45e24f249c9b"; // Kronos

interface MemberData {
  name: string;
  company?: string;
  classification?: string;
  phone?: string;
  email?: string;
  joinDate?: string;
}

function normalizeName(name: string): string {
  return name.replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function parseJoinDate(dateStr: string): Date | null {
  const match = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{2,4})$/);
  if (!match) return null;
  const [, day, month, yearStr] = match;
  let year = parseInt(yearStr, 10);
  if (year < 100) year = year < 50 ? 2000 + year : 1900 + year;
  const date = new Date(year, parseInt(month, 10) - 1, parseInt(day, 10));
  return isNaN(date.getTime()) ? null : date;
}

async function main() {
  const dataPath = path.join(__dirname, "..", "test-output", "member-data.json");
  const raw = readFileSync(dataPath, "utf-8");
  const memberData: MemberData[] = JSON.parse(raw);

  console.log(`Loaded ${memberData.length} members from member-data.json`);

  const prisma = new PrismaClient();

  try {
    // Fetch all Kronos members
    const dbMembers = await prisma.member.findMany({
      where: { chapterId: CHAPTER_ID },
      select: { id: true, firstName: true, lastName: true },
    });

    console.log(`Found ${dbMembers.length} members in DB`);

    // Build lookup
    const lookup = new Map<string, string>();
    for (const m of dbMembers) {
      lookup.set(normalizeName(`${m.firstName} ${m.lastName}`), m.id);
    }

    let updated = 0;
    let skipped = 0;
    const notFound: string[] = [];

    for (const data of memberData) {
      const memberId = lookup.get(normalizeName(data.name));

      if (!memberId) {
        notFound.push(data.name);
        continue;
      }

      const memberUpdate: Record<string, unknown> = {};
      if (data.company) memberUpdate.company = data.company;
      if (data.classification) memberUpdate.category = data.classification;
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
        console.log(`  ✓ ${data.name}: updated ${Object.keys(memberUpdate).join(", ")}`);
      } else {
        skipped++;
      }
    }

    console.log(`\n=== RESULTS ===`);
    console.log(`Updated: ${updated}`);
    console.log(`Skipped (no data): ${skipped}`);
    console.log(`Not found in DB: ${notFound.length}`);
    if (notFound.length > 0) {
      console.log(`Not found: ${notFound.join(", ")}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(console.error);
