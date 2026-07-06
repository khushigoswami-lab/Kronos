import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const MODULES = [
  { key: "scoring-system", name: "Scoring & Attendance", pricePerMemberPerTenure: 10, displayOrder: 1 },
  { key: "profile-reviews", name: "Profile Reviews", pricePerMemberPerTenure: 8, displayOrder: 2 },
  { key: "assignments", name: "Meeting Operations", pricePerMemberPerTenure: 10, displayOrder: 3 },
  { key: "seating", name: "Seating Arrangement", pricePerMemberPerTenure: 8, displayOrder: 4 },
  { key: "slide-manager", name: "Slide Manager", pricePerMemberPerTenure: 6, displayOrder: 5 },
  { key: "layouts", name: "Layout Builder", pricePerMemberPerTenure: 12, displayOrder: 6 },
  { key: "ppt-builder", name: "Presentation Suite", pricePerMemberPerTenure: 15, displayOrder: 7 },
  { key: "attendance", name: "Meeting Attendance", pricePerMemberPerTenure: 8, displayOrder: 8 },
];
// NOTE: prices above are placeholders pending the real chapter owner's actual pricing decisions.
// Ship with these, editable later via a lightweight admin edit surface (not built in this task).
// "Meeting Attendance" is deliberately named to avoid colliding with "Scoring & Attendance" above —
// they are unrelated modules.

async function seedModulesAndGrandfatherKronos() {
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
