import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    where: {
      email: { contains: "kronos", mode: "insensitive" },
    },
    select: {
      email: true,
      role: true,
      chapterId: true,
      firstName: true,
      lastName: true,
      status: true,
    },
  });

  console.log("Users with 'kronos' in email:");
  console.log(JSON.stringify(users, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
