import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  const chapter = await prisma.chapter.create({
    data: {
      name: "Verify Flow Test",
      slug: "verify-flow-test",
    },
  });

  const member = await prisma.member.create({
    data: {
      chapterId: chapter.id,
      firstName: "Verify",
      lastName: "Tester",
      email: "verify-test-member@example.com",
      company: "Test Co",
      category: "IT Services",
      joinDate: new Date(),
      status: "ACTIVE",
    },
  });

  const passwordHash = await bcrypt.hash("TestPassword123!", 12);
  const user = await prisma.user.create({
    data: {
      email: "verify-admin@example.com",
      passwordHash,
      role: "CHAPTER_ADMIN",
      chapterId: chapter.id,
      firstName: "Verify",
      lastName: "Admin",
      status: "ACTIVE",
    },
  });

  console.log(JSON.stringify({
    chapterId: chapter.id,
    chapterSlug: chapter.slug,
    memberId: member.id,
    userEmail: user.email,
  }, null, 2));
}

main().finally(() => prisma.$disconnect());
