import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Replaces the old 8-module à-la-carte catalog with 3 purchasable plans.
// "reports" is seeded INACTIVE — wired into the system but not yet purchasable
// since no /reports page exists yet (future work).
const MODULES = [
  {
    key: "traffic-lights",
    name: "Traffic Lights",
    description: "Weekly red/amber/green performance scoring for every member.",
    pricePerMemberPerTenure: 20,
    displayOrder: 1,
    status: "ACTIVE" as const,
  },
  {
    key: "ppt",
    name: "Presentation Suite",
    description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
    pricePerMemberPerTenure: 30,
    displayOrder: 2,
    status: "ACTIVE" as const,
  },
  {
    key: "reports",
    name: "Reports",
    description: "Chapter performance reports and exports.",
    pricePerMemberPerTenure: 0,
    displayOrder: 3,
    status: "INACTIVE" as const,
  },
];
// Prices confirmed by chapter owner 2026-07-14: Traffic Light ₹20/member/6mo,
// PPT Suite ₹30/member/6mo, Reports free. Still editable later via a
// lightweight admin edit surface (Phase 2, not built in this task).

const OLD_MODULE_KEYS = [
  "scoring-system",
  "profile-reviews",
  "assignments",
  "seating",
  "slide-manager",
  "layouts",
  "ppt-builder",
  "attendance",
];

async function seedModulesAndGrandfatherKronos() {
  // Old catalog was never wired to a real payment gateway — no real chapter
  // has a live subscription, so clearing these is safe (test/demo data only).
  const oldModules = await prisma.module.findMany({ where: { key: { in: OLD_MODULE_KEYS } } });
  if (oldModules.length > 0) {
    await prisma.chapterModuleSubscription.deleteMany({
      where: { moduleId: { in: oldModules.map((m) => m.id) } },
    });
    await prisma.module.deleteMany({ where: { id: { in: oldModules.map((m) => m.id) } } });
  }

  for (const m of MODULES) {
    await prisma.module.upsert({ where: { key: m.key }, create: m, update: {} });
  }

  const SUB_FEATURES: Record<string, string[]> = {
    "traffic-lights": ["Evolution", "Scoring System", "Members"],
    ppt: ["Seating Arrangement", "Profile Form & Profile Reviews", "Layouts", "Slide Manager"],
  };

  for (const [moduleKey, features] of Object.entries(SUB_FEATURES)) {
    const moduleRecord = await prisma.module.findUnique({ where: { key: moduleKey } });
    if (!moduleRecord) continue;
    for (const [index, name] of features.entries()) {
      const existing = await prisma.moduleSubFeature.findFirst({
        where: { moduleId: moduleRecord.id, name },
      });
      if (!existing) {
        await prisma.moduleSubFeature.create({
          data: { moduleId: moduleRecord.id, name, displayOrder: index },
        });
      }
    }
  }

  const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
  if (!kronos) {
    throw new Error("Kronos chapter not found — abort, do not seed a fresh empty grandfathering");
  }

  await prisma.chapter.update({
    where: { id: kronos.id },
    data: { seatCeiling: null, subscriptionRenewalDate: new Date("2099-01-01") },
  });

  const allModules = await prisma.module.findMany();
  for (const m of allModules) {
    await prisma.chapterModuleSubscription.upsert({
      where: { chapterId_moduleId: { chapterId: kronos.id, moduleId: m.id } },
      create: {
        chapterId: kronos.id,
        moduleId: m.id,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date("2099-01-01"),
      },
      update: {},
    });
  }

  console.log(`Seeded ${allModules.length} modules and grandfathered chapter "${kronos.name}" (${kronos.id}).`);
}

seedModulesAndGrandfatherKronos()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
