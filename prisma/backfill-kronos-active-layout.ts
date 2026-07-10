import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const kronosChapterId = process.env.KRONOS_CHAPTER_ID;
  if (!kronosChapterId) throw new Error("KRONOS_CHAPTER_ID env var required");

  const kronos = await prisma.chapter.findUniqueOrThrow({ where: { id: kronosChapterId } });

  const layout = await prisma.masterLayout.create({
    data: {
      chapterId: kronos.id,
      name: "Kronos Classic (baked theme)",
      description: "Represents Kronos's existing kronos_theme.pptx look. Cosmetic record only — actual rendering for Kronos bypasses this via resolve_theme_path()'s Kronos exemption (see MR-E).",
      document: { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "color", value: "#FFFFFF" }, elements: [], slots: [] },
    },
  });

  await prisma.chapter.update({
    where: { id: kronos.id },
    data: {
      activeMasterLayoutId: layout.id,
      activeLayoutSnapshot: layout.document as object,
      activeLayoutAppliedAt: new Date(),
    },
  });

  console.log(`Backfilled Kronos chapter ${kronos.id} with active layout ${layout.id}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
