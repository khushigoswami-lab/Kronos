import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KRONOS_CHAPTER_ID = "483a13ff-20a8-43af-ab41-e07e41108d84";

async function main() {
  console.log("Cleaning up old PENDING jobs for Kronos chapter...\n");

  // Delete old pending jobs (they're stale from Jan 10)
  const deleted = await prisma.bniFetchJob.deleteMany({
    where: {
      chapterId: KRONOS_CHAPTER_ID,
      status: "PENDING",
    },
  });

  console.log(`✅ Deleted ${deleted.count} stale jobs\n`);

  // Get a super admin user to use as triggeredBy
  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
  });

  if (!superAdmin) {
    throw new Error("No super admin user found");
  }

  // Create a new high-priority job
  console.log("Creating new fetch job for all report types...");

  const job = await prisma.bniFetchJob.create({
    data: {
      chapterId: KRONOS_CHAPTER_ID,
      reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT"],
      reportMonth: null, // Current month
      priority: 10, // High priority
      status: "PENDING",
      triggerType: "MANUAL",
      triggeredBy: superAdmin.id,
    },
  });

  console.log(`✅ Created new job: ${job.id}`);
  console.log(`   Report Types: ${job.reportTypes.join(", ")}`);
  console.log(`   Priority: ${job.priority}`);
  console.log(`   Status: ${job.status}`);
  console.log("\nThe bni-worker should pick this up within 5 seconds...");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
