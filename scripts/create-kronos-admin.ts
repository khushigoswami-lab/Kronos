import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  // Find Kronos chapter
  const kronosChapter = await prisma.chapter.findFirst({
    where: {
      OR: [
        { name: { contains: "Kronos", mode: "insensitive" } },
        { slug: { contains: "kronos", mode: "insensitive" } },
      ],
    },
  });

  if (!kronosChapter) {
    console.error("Kronos chapter not found!");
    process.exit(1);
  }

  console.log(`Found Kronos chapter: ${kronosChapter.name} (ID: ${kronosChapter.id})`);

  // Create Chapter Admin for Kronos
  const email = "kronos-admin@bni-tlr.com";
  const password = "KronosAdmin123!";

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    console.log(`User ${email} already exists. Updating...`);
    await prisma.user.update({
      where: { email },
      data: {
        chapterId: kronosChapter.id,
        passwordHash: await bcrypt.hash(password, 12),
      },
    });
    console.log(`Updated user: ${email}`);
  } else {
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: UserRole.CHAPTER_ADMIN,
        chapterId: kronosChapter.id,
        firstName: "Kronos",
        lastName: "Admin",
        status: UserStatus.ACTIVE,
      },
    });

    console.log(`Created Chapter Admin: ${user.email}`);
  }

  console.log(`\nCredentials:`);
  console.log(`  Email: ${email}`);
  console.log(`  Password: ${password}`);
}

main()
  .catch((e) => {
    console.error("Failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
