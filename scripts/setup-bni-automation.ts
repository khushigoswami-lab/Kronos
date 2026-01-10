/**
 * Setup BNI Automation
 *
 * This script:
 * 1. Stores encrypted BNI credentials for a chapter
 * 2. Creates a daily 9PM fetch schedule
 *
 * Run with:
 *   npx tsx scripts/setup-bni-automation.ts --username=your@email.com --password=yourpassword
 *
 * Or set environment variables:
 *   BNI_USERNAME=your@email.com BNI_PASSWORD=yourpassword npx tsx scripts/setup-bni-automation.ts
 */

import { PrismaClient } from "@prisma/client";
import * as crypto from "crypto";

const prisma = new PrismaClient();

// Encryption functions (matching worker/src/crypto/credentials.ts)
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
  const keyHex = process.env.BNI_ENCRYPTION_KEY;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("BNI_ENCRYPTION_KEY must be set to a 64-character hex string (32 bytes)");
  }
  return Buffer.from(keyHex, "hex");
}

interface EncryptedCredentials {
  encryptedUsername: string;
  encryptedPassword: string;
  iv: string;
}

function encryptCredentials(username: string, password: string): EncryptedCredentials {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const encryptField = (plaintext: string): string => {
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(plaintext, "utf8");
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([encrypted, authTag]).toString("base64");
  };

  return {
    encryptedUsername: encryptField(username),
    encryptedPassword: encryptField(password),
    iv: iv.toString("base64"),
  };
}

interface CLIArgs {
  username?: string;
  password?: string;
  chapterSlug?: string;
}

function parseArgs(): CLIArgs {
  const args: CLIArgs = {};

  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--username=")) {
      args.username = arg.split("=")[1];
    } else if (arg.startsWith("--password=")) {
      args.password = arg.split("=")[1];
    } else if (arg.startsWith("--chapter=")) {
      args.chapterSlug = arg.split("=")[1];
    }
  }

  // Also check environment variables
  if (!args.username) args.username = process.env.BNI_USERNAME;
  if (!args.password) args.password = process.env.BNI_PASSWORD;

  return args;
}

async function main() {
  console.log("=".repeat(70));
  console.log("BNI Automation Setup");
  console.log("=".repeat(70));
  console.log();

  const args = parseArgs();

  if (!args.username || !args.password) {
    console.error("Error: BNI credentials required");
    console.error();
    console.error("Usage:");
    console.error("  npx tsx scripts/setup-bni-automation.ts --username=email --password=pass");
    console.error();
    console.error("Or set environment variables:");
    console.error("  BNI_USERNAME=email BNI_PASSWORD=pass npx tsx scripts/setup-bni-automation.ts");
    await prisma.$disconnect();
    process.exit(1);
  }

  // Get chapter
  const chapterSlug = args.chapterSlug || "kronos";
  const chapter = await prisma.chapter.findFirst({
    where: { slug: chapterSlug },
  });

  if (!chapter) {
    console.error(`Error: Chapter '${chapterSlug}' not found`);
    await prisma.$disconnect();
    process.exit(1);
  }

  console.log(`Chapter: ${chapter.name} (${chapter.id})`);
  console.log();

  // Get admin user for createdBy
  const adminUser = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
  });

  if (!adminUser) {
    console.error("Error: No admin user found. Run seed-from-reports.ts first.");
    await prisma.$disconnect();
    process.exit(1);
  }

  // Step 1: Store encrypted credentials
  console.log("Step 1: Storing encrypted credentials...");

  const encrypted = encryptCredentials(args.username, args.password);

  await prisma.bniCredential.upsert({
    where: { chapterId: chapter.id },
    create: {
      chapterId: chapter.id,
      encryptedUsername: encrypted.encryptedUsername,
      encryptedPassword: encrypted.encryptedPassword,
      iv: encrypted.iv,
      isValidated: false,
      createdBy: adminUser.id,
    },
    update: {
      encryptedUsername: encrypted.encryptedUsername,
      encryptedPassword: encrypted.encryptedPassword,
      iv: encrypted.iv,
      isValidated: false,
    },
  });

  console.log("  ✓ Credentials encrypted and stored");
  console.log(`  ✓ Username: ${args.username.substring(0, 3)}***`);
  console.log();

  // Step 2: Create daily 9PM schedule
  console.log("Step 2: Creating fetch schedule...");

  // 9 PM IST = 15:30 UTC (IST is UTC+5:30)
  // But let's use local time for the server (which might be IST)
  // Cron: minute hour day month weekday
  // 0 21 * * * = Every day at 9:00 PM

  await prisma.bniFetchSchedule.upsert({
    where: { chapterId: chapter.id },
    create: {
      chapterId: chapter.id,
      isEnabled: true,
      // Daily at 9 PM for all periods
      earlyMonthCron: "0 21 1-7 * *",      // 9 PM daily, days 1-7
      midMonthCron: "0 21 8-24 * *",       // 9 PM daily, days 8-24
      lateMonthCron: "0 21 25-31 * *",     // 9 PM daily, days 25-31
      autoFetchPalms: true,
      autoFetchSponsor: true,
      autoFetchSlipsAudit: true,
      autoImportReports: true,
      timezone: "Asia/Kolkata",
    },
    update: {
      isEnabled: true,
      earlyMonthCron: "0 21 1-7 * *",
      midMonthCron: "0 21 8-24 * *",
      lateMonthCron: "0 21 25-31 * *",
      autoFetchPalms: true,
      autoFetchSponsor: true,
      autoFetchSlipsAudit: true,
      autoImportReports: true,
      timezone: "Asia/Kolkata",
    },
  });

  console.log("  ✓ Schedule created: Daily at 9:00 PM");
  console.log("  ✓ Auto-fetch: PALMS, Sponsor, Slips Audit");
  console.log("  ✓ Auto-import and score recalculation: Enabled");
  console.log();

  // Show summary
  console.log("=".repeat(70));
  console.log("Setup Complete!");
  console.log("-".repeat(70));
  console.log();
  console.log("  Chapter:     " + chapter.name);
  console.log("  BNI Login:   " + args.username);
  console.log("  Schedule:    Daily at 9:00 PM");
  console.log("  Reports:     PALMS, Sponsor, Slips Audit");
  console.log();
  console.log("The worker will automatically:");
  console.log("  1. Log into BNI Connect at 9 PM daily");
  console.log("  2. Download PALMS, Sponsor, and Slips Audit reports");
  console.log("  3. Import the data into the database");
  console.log("  4. Recalculate member scores");
  console.log();
  console.log("=".repeat(70));

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Fatal error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
