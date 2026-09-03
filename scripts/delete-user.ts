import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const email = "khushi.goswami@technodoc.in";
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    if (user.chapterId) {
      await prisma.chapter.delete({ where: { id: user.chapterId } });
      console.log("Deleted chapter: " + user.chapterId);
    }
    // Note: chapter.delete cascades to users in this schema usually, but let's be sure
    const stillExists = await prisma.user.findUnique({ where: { email } });
    if (stillExists) {
        await prisma.user.delete({ where: { email } });
    }
    console.log("Deleted user: " + email);
  } else {
    console.log("User not found!");
  }
}
main().catch(console.error).finally(() => prisma.$disconnect());
