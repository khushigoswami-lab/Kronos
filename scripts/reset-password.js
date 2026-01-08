const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const readline = require("readline");

const prisma = new PrismaClient();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function hashPassword(password) {
  return await bcrypt.hash(password, 10);
}

async function main() {
  console.log("\n=== Reset User Password ===\n");

  const email = await question("User Email: ");

  // Check if user exists
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user) {
    console.log(`\n❌ User with email "${email}" not found.\n`);
    rl.close();
    await prisma.$disconnect();
    return;
  }

  console.log(`\nFound user: ${user.firstName} ${user.lastName} (${user.role})`);

  const newPassword = await question("New Password: ");
  const confirmPassword = await question("Confirm Password: ");

  if (newPassword !== confirmPassword) {
    console.log("\n❌ Passwords do not match!\n");
    rl.close();
    await prisma.$disconnect();
    return;
  }

  if (newPassword.length < 6) {
    console.log("\n❌ Password must be at least 6 characters long!\n");
    rl.close();
    await prisma.$disconnect();
    return;
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.user.update({
    where: { email: email.toLowerCase() },
    data: { passwordHash },
  });

  console.log(`\n✅ Password updated successfully for ${user.email}\n`);

  rl.close();
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error("\n❌ Error:", error.message);
  process.exit(1);
});
