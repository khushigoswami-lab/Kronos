import { PrismaClient, type Prisma } from "@prisma/client";
import seedData from "./seed-modules-data.json";
const prisma = new PrismaClient();
// Catalog seeding is additive. Existing catalog prices, subscriptions and paid history remain authoritative.
async function seedCatalog() {
  for (const catalogModule of seedData.modules) {
    await prisma.module.upsert({ where: { key: catalogModule.key }, create: catalogModule as Prisma.ModuleCreateInput, update: {} });
  }
  const features = { "traffic-lights": ["Evolution", "Scoring System", "Members"], ppt: ["Seating Arrangement", "Profile Form & Profile Reviews", "Layouts", "Slide Manager"] };
  for (const [key, names] of Object.entries(features)) {
    const catalogModule = await prisma.module.findUnique({ where: { key } });
    if (!catalogModule) continue;
    for (const [displayOrder, name] of names.entries()) {
      if (!await prisma.moduleSubFeature.findFirst({ where: { moduleId: catalogModule.id, name } })) {
        await prisma.moduleSubFeature.create({ data: { moduleId: catalogModule.id, name, displayOrder } });
      }
    }
  }
}
seedCatalog().catch(() => { console.error("Module seed failed"); process.exitCode = 1; }).finally(() => prisma.$disconnect());
