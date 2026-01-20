import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const chapters = await prisma.chapter.findMany({
    select: {
      id: true,
      name: true,
      status: true,
    },
  });

  console.log(`Found ${chapters.length} chapters:\n`);

  for (const chapter of chapters) {
    const credentialCount = await prisma.bniCredential.count({
      where: { chapterId: chapter.id },
    });
    const jobCount = await prisma.bniFetchJob.count({
      where: { chapterId: chapter.id },
    });

    console.log(`Name: ${chapter.name}`);
    console.log(`ID: ${chapter.id}`);
    console.log(`Status: ${chapter.status}`);
    console.log(`Has Credentials: ${credentialCount > 0 ? "Yes" : "No"}`);
    console.log(`Fetch Jobs: ${jobCount}`);
    console.log("---");
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
