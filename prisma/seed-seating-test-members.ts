/**
 * One-off local dev fixture: creates Member + MemberProfile rows matching the
 * real names from the seating-import screenshot (2026-07-04), so the
 * seating CSV/Excel matching fix (docs/plans/2026-07-04-seating-csv-excel-import-fix.md)
 * has real data to test against locally. "VISITOR" is deliberately excluded —
 * it's a placeholder seat value, not a real member.
 *
 * Run: npx tsx prisma/seed-seating-test-members.ts
 */
import { PrismaClient, MemberStatus } from "@prisma/client";

const prisma = new PrismaClient();

const TEST_MEMBERS = [
  { firstName: "Kinnari", lastName: "Soni", category: "Interior Design", company: "Soni Interiors" },
  { firstName: "Kavit", lastName: "Shah", category: "Real Estate", company: "Shah Realty" },
  { firstName: "Jaimin", lastName: "Mehta", category: "Chartered Accountant", company: "Mehta & Associates" },
  { firstName: "Darshan", lastName: "Panchal", category: "Web Development", company: "Panchal Web Solutions" },
  { firstName: "Kaumil", lastName: "Patel", category: "Insurance Advisory", company: "Patel Insurance Services" },
  { firstName: "Dr. Ronak", lastName: "Patel", category: "Dentistry", company: "Patel Dental Clinic" },
  { firstName: "Yashpal", lastName: "Chovatia", category: "Event Management", company: "Chovatia Events" },
  { firstName: "Chintan", lastName: "Vora", category: "Photography", company: "Vora Studios" },
  { firstName: "Ravi", lastName: "Shah", category: "Textile Manufacturing", company: "Shah Textiles" },
  { firstName: "Dr. Nachiket", lastName: "Kaneria", category: "Orthopedics", company: "Kaneria Ortho Clinic" },
  { firstName: "Divya", lastName: "Patel", category: "Interior Design", company: "Divya Interiors" },
  { firstName: "Mansi", lastName: "Gupta", category: "Jewelry Design", company: "Gupta Jewels" },
  { firstName: "Vivek", lastName: "Sarin", category: "IT Consulting", company: "Sarin IT Solutions" },
  { firstName: "Dr. Riddhi", lastName: "Mehta", category: "Dermatology", company: "Mehta Skin Clinic" },
  { firstName: "Prashant", lastName: "Patel", category: "Automobile Sales", company: "Patel Motors" },
  { firstName: "Nandesh", lastName: "Sampat", category: "Financial Planning", company: "Sampat Wealth Advisors" },
  { firstName: "Smit", lastName: "Shah", category: "Digital Marketing", company: "Shah Digital" },
  { firstName: "Jinal", lastName: "Shah", category: "Legal Services", company: "Shah & Co. Advocates" },
  { firstName: "Ankus", lastName: "Dharikar", category: "Civil Engineering", company: "Dharikar Constructions" },
  { firstName: "Niti", lastName: "Singhal", category: "Fashion Design", company: "Singhal Couture" },
  // Explicit title-stripping edge case, called out by name during design:
  // a CSV row of "CA Saharsh Gandhi" must resolve to this member, stored clean.
  { firstName: "Saharsh", lastName: "Gandhi", category: "Chartered Accountant", company: "Gandhi & Co." },
];

function emailFor(firstName: string, lastName: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  return `${clean(firstName)}.${clean(lastName)}@example.com`;
}

async function main() {
  const chapter = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
  if (!chapter) {
    throw new Error('No chapter with slug "kronos" found — aborting rather than seeding against the wrong chapter.');
  }
  console.log(`Seeding ${TEST_MEMBERS.length} test members into chapter "${chapter.name}" (${chapter.id})\n`);

  for (const m of TEST_MEMBERS) {
    const email = emailFor(m.firstName, m.lastName);

    const member = await prisma.member.upsert({
      where: { chapterId_email: { chapterId: chapter.id, email } },
      update: {},
      create: {
        chapterId: chapter.id,
        firstName: m.firstName,
        lastName: m.lastName,
        email,
        company: m.company,
        category: m.category,
        joinDate: new Date("2024-01-15"),
        status: MemberStatus.ACTIVE,
      },
    });

    await prisma.memberProfile.upsert({
      where: { memberId: member.id },
      update: {},
      create: {
        memberId: member.id,
        nameAsPerBniConnect: `${m.firstName} ${m.lastName}`,
        displayFirstName: m.firstName,
        displayLastName: m.lastName,
        companyName: m.company,
        phoneNumber: "+91 9800000000",
        email,
        joinDate: new Date("2024-01-15"),
        bniCategory: m.category,
        presentingCategory: m.category,
        productsServices: `${m.category} services`,
        businessDescription: `${m.company} provides professional ${m.category.toLowerCase()} services to individuals and businesses.`,
        specificAsk: `Introductions to potential clients in ${m.category}`,
        generalAsk: "Referrals from your network",
        specificGive: `Free initial consultation in ${m.category}`,
        officeCity: "Ahmedabad",
        officeState: "Gujarat",
        officeCountry: "India",
      },
    });

    console.log(`  ✓ ${m.firstName} ${m.lastName} (${email})`);
  }

  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
