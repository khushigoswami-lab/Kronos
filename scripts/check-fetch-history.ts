import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KRONOS_CHAPTER_ID = "483a13ff-20a8-43af-ab41-e07e41108d84";

async function main() {
  console.log("Checking BNI fetch history for Kronos chapter...\n");

  // Check fetch history
  const fetches = await prisma.bniFetchHistory.findMany({
    where: { chapterId: KRONOS_CHAPTER_ID },
    orderBy: { startedAt: "desc" },
    take: 10,
  });

  console.log(`Found ${fetches.length} fetch records:\n`);
  fetches.forEach((fetch) => {
    console.log(`Report Type: ${fetch.reportType}`);
    console.log(`Success: ${fetch.success ? "Yes" : "No"}`);
    console.log(`Started: ${fetch.startedAt}`);
    console.log(`Completed: ${fetch.completedAt || "N/A"}`);
    console.log(`Error: ${fetch.errorMessage || "None"}`);
    console.log("---");
  });

  // Check scheduled fetches
  const schedule = await prisma.bniFetchSchedule.findUnique({
    where: { chapterId: KRONOS_CHAPTER_ID },
  });

  console.log("\nScheduled Fetch Configuration:");
  console.log(JSON.stringify(schedule, null, 2));

  // Check credentials
  const credentials = await prisma.bniCredential.findUnique({
    where: { chapterId: KRONOS_CHAPTER_ID },
    select: {
      id: true,
      isValidated: true,
      lastValidatedAt: true,
      validationError: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  console.log("\nCredentials Status:");
  console.log(JSON.stringify(credentials, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
