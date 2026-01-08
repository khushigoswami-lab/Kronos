import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth-utils";
import * as readline from "readline";

const prisma = new PrismaClient();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function main() {
  console.log("\n=== Create Super Admin User ===\n");

  const email = await question("Email: ");
  const firstName = await question("First Name: ");
  const lastName = await question("Last Name: ");
  const password = await question("Password: ");

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      firstName,
      lastName,
      passwordHash,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    },
  });

  console.log(`\n✅ Super Admin created: ${user.email}\n`);

  rl.close();
  await prisma.$disconnect();
}

main().catch(console.error);
