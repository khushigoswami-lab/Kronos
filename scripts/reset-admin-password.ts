import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  const email = "admin@bni-tlr.com";
  const password = "Admin123!";
  const passwordHash = await bcrypt.hash(password, 12);

  // Try to update existing user, or create if not exists
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash },
    create: {
      email,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      firstName: "Super",
      lastName: "Admin",
      status: UserStatus.ACTIVE,
    },
  });

  console.log("User ready!");
  console.log(`Email: ${user.email}`);
  console.log(`Password: ${password}`);
  console.log(`Role: ${user.role}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
