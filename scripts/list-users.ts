import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    select: { email: true, role: true, firstName: true, lastName: true },
  });

  console.log("Existing users in database:");
  if (users.length === 0) {
    console.log("  (no users found)");
  } else {
    users.forEach((u) => console.log(`  - ${u.email} (${u.role})`));
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
