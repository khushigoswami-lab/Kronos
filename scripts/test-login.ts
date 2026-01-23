import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function testLogin() {
  const email = "kronos@bni-tlr.com";
  const password = "Kronos@123";

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user) {
    console.error("❌ User not found");
    return;
  }

  console.log("✓ User found:");
  console.log(`  Email: ${user.email}`);
  console.log(`  Status: ${user.status}`);
  console.log(`  Role: ${user.role}`);
  console.log(`  Password hash: ${user.passwordHash.substring(0, 20)}...`);

  const isValid = await bcrypt.compare(password, user.passwordHash);

  if (isValid) {
    console.log("\n✓ Password is VALID");
  } else {
    console.log("\n❌ Password is INVALID");

    // Try hashing the password to see what it should be
    const newHash = await bcrypt.hash(password, 12);
    console.log(`\nNew hash generated: ${newHash.substring(0, 20)}...`);
  }
}

testLogin()
  .catch((e) => {
    console.error("Failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
