// Plain-Node (CommonJS) mirror of seed-modules.ts, for environments where
// ts-node/typescript aren't available — namely the production Docker image,
// whose runner stage only copies the Next.js standalone build plus the
// Prisma client packages (see Dockerfile), not devDependencies. Module data
// lives in seed-modules-data.json, shared with seed-modules.ts, so prices
// and keys can't drift between the two entry points.
const { PrismaClient } = require("@prisma/client");
const seedData = require("./seed-modules-data.json");

const prisma = new PrismaClient();

const MODULES = seedData.modules;
const OLD_MODULE_KEYS = seedData.oldModuleKeys;

async function seedModulesAndGrandfatherKronos() {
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
