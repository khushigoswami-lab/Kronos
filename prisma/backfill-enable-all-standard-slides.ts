import { PrismaClient } from "@prisma/client";
import { DEFAULT_STARTER_SLIDE_KEYS } from "../src/lib/ppt-slides";
import { seedDefaultSlides } from "../src/lib/seedRoleDefaults";

const prisma = new PrismaClient();

async function main() {
  const chapters = await prisma.chapter.findMany({
    select: { id: true, name: true, slug: true },
  });

  console.log(`Found ${chapters.length} chapter(s) to synchronize with standard BNI meeting slides.`);

  for (const chapter of chapters) {
    // 1. Seed any missing catalog slides
    await seedDefaultSlides(prisma, chapter.id);

    // 2. Enable all standard BNI meeting slides
    const res = await prisma.slideDefinition.updateMany({
      where: {
        chapterId: chapter.id,
        slideKey: { in: Array.from(DEFAULT_STARTER_SLIDE_KEYS) },
      },
      data: {
        isEnabled: true,
      },
    });

    const totalEnabled = await prisma.slideDefinition.count({
      where: { chapterId: chapter.id, isEnabled: true },
    });

    console.log(
      `Chapter "${chapter.name}" (${chapter.slug}): enabled ${res.count} standard slides (total enabled now: ${totalEnabled})`
    );
  }

  console.log("\nStandard BNI meeting slide backfill completed successfully!");
}

main()
  .catch((e) => {
    console.error("Backfill failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
