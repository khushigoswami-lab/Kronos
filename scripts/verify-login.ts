import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  const email = "kronos-admin@bni-tlr.com";
  const password = "KronosAdmin123!";

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    console.log("User not found!");
    return;
  }

  console.log(`Found user: ${user.email}`);
  console.log(`Password hash: ${user.passwordHash.substring(0, 20)}...`);

  const isValid = await bcrypt.compare(password, user.passwordHash);
  console.log(`Password "${password}" is valid: ${isValid}`);

  // Also test with the hash generated fresh
  const newHash = await bcrypt.hash(password, 12);
  console.log(`New hash: ${newHash.substring(0, 20)}...`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
