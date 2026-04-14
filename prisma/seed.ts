import { PrismaClient, UserRole, UserStatus, ChapterStatus, MemberStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { seedDefaultRoles } from "../src/lib/seedRoleDefaults";

const prisma = new PrismaClient();

// Default scoring thresholds from PRD
const defaultScoringRules = [
  {
    metricName: "attendance",
    maxScore: 10,
    weight: 10, // out of 100
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 96, score: 10 },
      { minValue: 88, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "one_to_ones",
    maxScore: 20,
    weight: 20,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 1.0, score: 20 },
      { minValue: 0.75, score: 15 },
      { minValue: 0.5, score: 10 },
      { minValue: 0.25, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "ceus",
    maxScore: 10,
    weight: 10,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 0.5, score: 10 },
      { minValue: 0.01, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "referrals",
    maxScore: 25,

    
    weight: 25,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 1.25, score: 25 },
      { minValue: 1.0, score: 20 },
      { minValue: 0.75, score: 15 },
      { minValue: 0.5, score: 10 },
      { minValue: 0.25, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "tyfcb",
    maxScore: 5,
    weight: 5,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 30, score: 5 },
      { minValue: 15, score: 4 },
      { minValue: 5, score: 3 },
      { minValue: 2, score: 2 },
      { minValue: 0.01, score: 1 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "visitors",
    maxScore: 25,
    weight: 25,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 5, score: 25 },
      { minValue: 4, score: 20 },
      { minValue: 3, score: 15 },
      { minValue: 2, score: 10 },
      { minValue: 1, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
  {
    metricName: "sponsors",
    maxScore: 5,
    weight: 5,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 1, score: 5 },
      { minValue: 0, score: 0 },
    ],
  },
];

async function main() {
  console.log("Starting database seed...\n");

  // Create Super Admin
  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL || "admin@bnitlr.local";
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD || "admin123";

  const existingAdmin = await prisma.user.findUnique({
    where: { email: superAdminEmail },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(superAdminPassword, 12);

    const superAdmin = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        firstName: "Super",
        lastName: "Admin",
        status: UserStatus.ACTIVE,
      },
    });

    console.log(`Created Super Admin: ${superAdmin.email}`);
  } else {
    console.log(`Super Admin already exists: ${existingAdmin.email}`);
  }

  // Create Global Scoring Rules (chapterId = null)
  console.log("\nCreating global scoring rules...");

  for (const rule of defaultScoringRules) {
    const existingRule = await prisma.scoringRule.findFirst({
      where: {
        chapterId: null,
        metricName: rule.metricName,
      },
    });

    if (!existingRule) {
      await prisma.scoringRule.create({
        data: {
          chapterId: null,
          metricName: rule.metricName,
          maxScore: rule.maxScore,
          weight: rule.weight,
          measurementPeriod: rule.measurementPeriod,
          thresholds: rule.thresholds,
          isActive: true,
        },
      });
      console.log(`  Created scoring rule: ${rule.metricName}`);
    } else {
      console.log(`  Scoring rule already exists: ${rule.metricName}`);
    }
  }

  // Create Demo Chapter (optional, for development)
  if (process.env.CREATE_DEMO_DATA === "true") {
    console.log("\nCreating demo chapter and members...");

    const demoChapter = await prisma.chapter.upsert({
      where: { slug: "demo-chapter" },
      update: {},
      create: {
        name: "Demo Chapter",
        slug: "demo-chapter",
        membershipFee: 1000,
        currency: "USD",
        timezone: "America/New_York",
        status: ChapterStatus.ACTIVE,
        settings: {
          meetingDay: "Wednesday",
          meetingTime: "07:00",
        },
      },
    });

    console.log(`  Created/found demo chapter: ${demoChapter.name}`);

    // Seed default roles for the demo chapter
    const existingRoles = await prisma.roleDefinition.count({
      where: { chapterId: demoChapter.id },
    });

    if (existingRoles === 0) {
      await seedDefaultRoles(prisma, demoChapter.id);
      console.log(`  Seeded default roles for demo chapter`);
    } else {
      console.log(`  Default roles already exist for demo chapter (${existingRoles} roles)`);
    }

    // Create Chapter Admin for demo
    const chapterAdminEmail = "chapter-admin@bnitlr.local";
    const existingChapterAdmin = await prisma.user.findUnique({
      where: { email: chapterAdminEmail },
    });

    if (!existingChapterAdmin) {
      const passwordHash = await bcrypt.hash("chapter123", 12);

      const chapterAdmin = await prisma.user.create({
        data: {
          email: chapterAdminEmail,
          passwordHash,
          role: UserRole.CHAPTER_ADMIN,
          chapterId: demoChapter.id,
          firstName: "Chapter",
          lastName: "Admin",
          status: UserStatus.ACTIVE,
        },
      });

      console.log(`  Created Chapter Admin: ${chapterAdmin.email}`);
    }

    // Create sample members
    const sampleMembers = [
      { firstName: "John", lastName: "Smith", company: "Smith Consulting", category: "Business Consulting" },
      { firstName: "Jane", lastName: "Doe", company: "Doe Marketing", category: "Marketing" },
      { firstName: "Robert", lastName: "Johnson", company: "RJ Accounting", category: "Accounting" },
      { firstName: "Emily", lastName: "Williams", company: "Williams Insurance", category: "Insurance" },
      { firstName: "Michael", lastName: "Brown", company: "Brown IT Services", category: "IT Services" },
    ];

    for (const member of sampleMembers) {
      const email = `${member.firstName.toLowerCase()}.${member.lastName.toLowerCase()}@example.com`;

      await prisma.member.upsert({
        where: {
          chapterId_email: {
            chapterId: demoChapter.id,
            email,
          },
        },
        update: {},
        create: {
          chapterId: demoChapter.id,
          firstName: member.firstName,
          lastName: member.lastName,
          email,
          company: member.company,
          category: member.category,
          joinDate: new Date("2024-01-01"),
          status: MemberStatus.ACTIVE,
        },
      });
    }

    console.log(`  Created ${sampleMembers.length} sample members`);
  }

  console.log("\nDatabase seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
