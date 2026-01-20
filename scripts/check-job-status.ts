import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const jobId = "ab718c60-0647-4d1e-9b74-db44734b5fbe";

  const job = await prisma.bniFetchJob.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    console.log("Job not found");
    return;
  }

  console.log("Job Status:", job.status);
  console.log("Started At:", job.startedAt);
  console.log("Completed At:", job.completedAt);
  console.log("Attempts:", job.attempts);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
