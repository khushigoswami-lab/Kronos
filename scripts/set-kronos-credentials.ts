/**
 * Script to set BNI credentials for Kronos chapter
 * Usage: npx tsx scripts/set-kronos-credentials.ts
 */

import { PrismaClient } from "@prisma/client";
import { encryptCredentials } from "../src/lib/crypto/credentials";

const prisma = new PrismaClient();

const KRONOS_CHAPTER_ID = "483a13ff-20a8-43af-ab41-e07e41108d84";
const USERNAME = "shahviral18@gmail.com";
const PASSWORD = "Common123";

async function main() {
  try {
    console.log("Setting BNI credentials for Kronos chapter...");

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: KRONOS_CHAPTER_ID },
    });

    if (!chapter) {
      console.error(`Chapter with ID ${KRONOS_CHAPTER_ID} not found`);
      process.exit(1);
    }

    console.log(`Found chapter: ${chapter.name}`);

    // Get a super admin user to set as creator
    const superAdmin = await prisma.user.findFirst({
      where: { role: "SUPER_ADMIN" },
    });

    if (!superAdmin) {
      console.error("No super admin user found");
      process.exit(1);
    }

    // Encrypt credentials
    const encrypted = encryptCredentials({
      username: USERNAME,
      password: PASSWORD,
    });

    // Upsert credential
    const credential = await prisma.bniCredential.upsert({
      where: { chapterId: KRONOS_CHAPTER_ID },
      create: {
        chapterId: KRONOS_CHAPTER_ID,
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        isValidated: false,
        createdBy: superAdmin.id,
      },
      update: {
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        isValidated: false,
        validationError: null,
      },
    });

    console.log("✅ Credentials set successfully!");
    console.log(`   Chapter: ${chapter.name}`);
    console.log(`   Username: ${USERNAME}`);
    console.log(`   Credential ID: ${credential.id}`);
    console.log("\nYou can now fetch reports from the admin panel:");
    console.log(`   http://localhost:3000/admin/chapters/${KRONOS_CHAPTER_ID}`);
  } catch (error) {
    console.error("Error setting credentials:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
