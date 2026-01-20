import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KRONOS_CHAPTER_ID = "483a13ff-20a8-43af-ab41-e07e41108d84";

async function main() {
  console.log("Checking BNI fetch jobs for Kronos chapter...\n");

  // Check for any jobs
  const jobs = await prisma.bniFetchJob.findMany({
    where: { chapterId: KRONOS_CHAPTER_ID },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  console.log(`Found ${jobs.length} fetch jobs:\n`);
  jobs.forEach((job) => {
    console.log(`Job ID: ${job.id}`);
    console.log(`Status: ${job.status}`);
    console.log(`Report Types: ${job.reportTypes.join(", ")}`);
    console.log(`Created: ${job.createdAt}`);
    console.log(`Started: ${job.startedAt || "N/A"}`);
    console.log(`Completed: ${job.completedAt || "N/A"}`);
    console.log(`Trigger Type: ${job.triggerType}`);
    console.log(`Attempts: ${job.attempts}`);
    console.log("---");
  });

  // Count by status
  const statusCounts = await prisma.bniFetchJob.groupBy({
    by: ["status"],
    where: { chapterId: KRONOS_CHAPTER_ID },
    _count: true,
  });

  console.log("\nJobs by status:");
  statusCounts.forEach((group) => {
    console.log(`  ${group.status}: ${group._count}`);
  });
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
