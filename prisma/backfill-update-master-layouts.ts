import { PrismaClient } from "@prisma/client";
import { defaultLayoutDocument, defaultLayoutName } from "../src/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS, type TemplateKey } from "../src/lib/ppt/template-slots";

const prisma = new PrismaClient();

async function main() {
  console.log("Starting MasterLayout backfill...");

  // 1. Update existing MasterLayout records for all template keys
  const chapters = await prisma.chapter.findMany({
    select: { id: true, name: true, activeMasterLayoutId: true },
  });
  console.log(`Found ${chapters.length} chapters.`);

  let totalUpdated = 0;
  let totalCreated = 0;

  for (const chapter of chapters) {
    for (const key of TEMPLATE_KEYS) {
      const canonicalName = defaultLayoutName(key);
      const doc = defaultLayoutDocument(key);

      // Find if layout already exists for this chapter & template
      const existing = await prisma.masterLayout.findFirst({
        where: {
          chapterId: chapter.id,
          OR: [
            { name: canonicalName },
            { name: { contains: key } },
          ],
        },
      });

      if (existing) {
        await prisma.masterLayout.update({
          where: { id: existing.id },
          data: {
            document: doc as any,
            updatedAt: new Date(),
          },
        });
        totalUpdated++;
      } else {
        try {
          await prisma.masterLayout.create({
            data: {
              chapterId: chapter.id,
              name: canonicalName,
              description: `Default layout for ${key}`,
              document: doc as any,
            },
          });
          totalCreated++;
        } catch {
          // ignore unique constraint collisions
        }
      }
    }

    // If chapter has an active master layout, refresh its snapshot
    if (chapter.activeMasterLayoutId) {
      const activeLayout = await prisma.masterLayout.findUnique({
        where: { id: chapter.activeMasterLayoutId },
      });
      if (activeLayout) {
        await prisma.chapter.update({
          where: { id: chapter.id },
          data: {
            activeLayoutSnapshot: activeLayout.document as object,
            activeLayoutAppliedAt: new Date(),
          },
        });
      }
    }
  }

  // 2. Ensure SlideDefinition and RoleSlideMapping for slide_03_success_story point to single_person
  const updatedSlides = await prisma.slideDefinition.updateMany({
    where: { slideKey: "slide_03_success_story" },
    data: { templateKey: "single_person" },
  });

  const updatedRoleMappings = await prisma.roleSlideMapping.updateMany({
    where: { slideId: "slide_03_success_story" },
    data: { templateKey: "single_person" },
  });

  console.log(`MasterLayout backfill complete:`);
  console.log(`- Updated layouts: ${totalUpdated}`);
  console.log(`- Created layouts: ${totalCreated}`);
  console.log(`- Updated slide_03 SlideDefinitions: ${updatedSlides.count}`);
  console.log(`- Updated slide_03 RoleSlideMappings: ${updatedRoleMappings.count}`);
}

main()
  .catch((e) => {
    console.error("Backfill failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
