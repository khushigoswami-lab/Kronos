import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { seedDefaultSlides } from "../src/lib/seedRoleDefaults";
import { DEFAULT_STARTER_SLIDE_KEYS } from "../src/lib/ppt-slides";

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
  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL || "admin@bni-tlr.com";
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD || "Admin123!";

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

  // Seed slide definitions for ALL existing chapters (one-time backfill)
  const allChapters = await prisma.chapter.findMany({ select: { id: true, name: true } });
  for (const chapter of allChapters) {
    await seedDefaultSlides(prisma, chapter.id);
    await prisma.slideDefinition.updateMany({
      where: {
        chapterId: chapter.id,
        slideKey: { in: Array.from(DEFAULT_STARTER_SLIDE_KEYS) },
      },
      data: {
        isEnabled: true,
      },
    });
  }
  console.log(`  Seeded and enabled standard slide definitions for ${allChapters.length} chapter(s)`);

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
