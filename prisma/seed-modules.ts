import { PrismaClient } from "@prisma/client";
import seedData from "./seed-modules-data.json";

const prisma = new PrismaClient();

// Replaces the old 8-module à-la-carte catalog with 3 purchasable plans.
// "reports" is seeded INACTIVE — wired into the system but not yet purchasable
// since no /reports page exists yet (future work).
//
// Module/key data lives in seed-modules-data.json — shared verbatim with
// seed-modules.cjs (the plain-Node script the production Docker image runs,
// since ts-node/typescript aren't in that image's runtime stage) so the two
// never drift.
const MODULES = seedData.modules as Array<{
  key: string;
  name: string;
  description: string;
  pricePerMemberPerTenure: number;
  displayOrder: number;
  status: "ACTIVE" | "INACTIVE";
}>;
// Prices confirmed: Traffic Light ₹20/member/6mo,
// PPT Suite ₹25/member/6mo, Reports ₹5/member/6mo. Still editable later via a
// lightweight admin edit surface (Phase 2, not built in this task).

const OLD_MODULE_KEYS: string[] = seedData.oldModuleKeys;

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
  if (kronos) {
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
  } else {
    const allModules = await prisma.module.findMany();
    console.log(`Seeded ${allModules.length} modules (Kronos chapter not found, skipped grandfathering).`);
  }
}

seedModulesAndGrandfatherKronos()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
