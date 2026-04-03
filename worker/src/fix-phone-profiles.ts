/**
 * One-time fix: Create MemberProfile records with phone/email data from scraped reports
 *
 * Run: cd worker && DATABASE_URL='...' npx tsx src/fix-phone-profiles.ts
 */

import { readFileSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const CHAPTER_ID = "612ceca3-d861-473f-981e-45e24f249c9b";

interface MemberData {
  name: string;
  phone?: string;
  email?: string;
  company?: string;
  classification?: string;
  joinDate?: string;
}

function normalizeName(name: string): string {
  return name.replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

async function main() {
  const dataPath = path.join(__dirname, "..", "test-output", "member-data.json");
  const memberData: MemberData[] = JSON.parse(readFileSync(dataPath, "utf-8"));
  console.log(`Loaded ${memberData.length} members`);

  const prisma = new PrismaClient();

  try {
    const dbMembers = await prisma.member.findMany({
      where: { chapterId: CHAPTER_ID },
      select: { id: true, firstName: true, lastName: true },
    });

    const lookup = new Map<string, string>();
    for (const m of dbMembers) {
      lookup.set(normalizeName(`${m.firstName} ${m.lastName}`), m.id);
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const d of memberData) {
      if (!d.phone) { skipped++; continue; }

      const memberId = lookup.get(normalizeName(d.name));
      if (!memberId) { skipped++; continue; }

      const existing = await prisma.memberProfile.findUnique({ where: { memberId } });

      if (existing) {
        if (!existing.phone) {
          await prisma.memberProfile.update({
            where: { memberId },
            data: { phone: d.phone },
          });
          updated++;
          console.log(`  Updated phone for ${d.name}: ${d.phone}`);
        }
      } else {
        const nameParts = d.name.split(" ");
        const firstName = nameParts[0];
        const lastName = nameParts.slice(1).join(" ");
        const email = d.email && !d.email.startsWith("pending-") ? d.email : null;

        await prisma.memberProfile.create({
          data: {
            memberId,
            displayFirstName: firstName,
            displayLastName: lastName,
            phone: d.phone,
            email,
            bniCategory: d.classification || null,
          },
        });
        created++;
        console.log(`  Created profile for ${d.name} (phone: ${d.phone})`);
      }
    }

    console.log(`\n=== RESULTS ===`);
    console.log(`Created: ${created}`);
    console.log(`Updated: ${updated}`);
    console.log(`Skipped: ${skipped}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(console.error);
