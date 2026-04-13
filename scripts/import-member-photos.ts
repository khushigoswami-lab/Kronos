/**
 * Import member photos from a local folder into the database.
 *
 * Usage:
 *   npx ts-node -O "{\"module\":\"commonjs\"}" scripts/import-member-photos.ts [folder]
 *
 * Default folder: C:\Users\Admin\Downloads\photos\photos
 * Photos are copied to: public/uploads/members/
 * DB field updated: MemberProfile.memberPhotoUrl
 *
 * Behaviour:
 *   - Always overwrites the memberPhotoUrl, even if one already exists.
 *   - If two source files match the same member, only the first is used.
 *   - Extensionless image files (e.g. JPEG without .jpg) are detected by magic bytes.
 *   - If no member match is found after fuzzy + title-strip matching,
 *     a new Member record is created in the DB (uses the first/only chapter).
 */

import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";

const prisma = new PrismaClient();

const SOURCE_DIR =
  process.argv[2] || "C:\\Users\\Admin\\Downloads\\photos\\photos";
const DEST_DIR = path.join(process.cwd(), "public", "uploads", "members");

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp"]);

// Skip files that don't look like member names
const SKIP_PREFIXES = ["picture", "whatsapp", "img_", "photo", "screenshot"];

// Title prefixes to strip before matching (lowercase)
const TITLE_PREFIXES = ["dr ", "dr. ", "ca ", "ca. ", "cs ", "cs. ", "mr ", "mr. ", "ms ", "ms. ", "mrs ", "mrs. "];

// Manual name corrections for common typos in filenames
const NAME_CORRECTIONS: Record<string, string> = {
  "mmyra thakker": "myra thakker",
  "darsshan panchal": "darshan panchal",
  "dhrumell shah": "dhrumil shah",
  "virral shah": "viral shah",
  "ruhir bhatt": "ruchir bhatt",
  "anuj anjarai": "anuj anjaria",
};

/** Detect image type from magic bytes for extensionless files */
function detectExtByMagic(filePath: string): string | null {
  try {
    const buf = Buffer.alloc(8);
    const fd = fs.openSync(filePath, "r");
    const bytesRead = fs.readSync(fd, buf, 0, 8, 0);
    fs.closeSync(fd);
    if (bytesRead < 2) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "gif";
    if (
      buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[4] === 0x57 && buf[5] === 0x45 && buf[6] === 0x42 && buf[7] === 0x50
    ) return "webp";
    return null;
  } catch {
    return null;
  }
}

/** Normalize a name: lowercase, collapse whitespace */
function norm(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Strip common title prefixes from a normalized name */
function stripTitle(name: string): string {
  for (const prefix of TITLE_PREFIXES) {
    if (name.startsWith(prefix)) return name.slice(prefix.length).trim();
  }
  return name;
}

/** Extract a likely human name from a filename (no extension). */
function nameFromFilename(filename: string): string | null {
  let base = filename;
  for (let i = 0; i < 3; i++) {
    const lastDot = base.lastIndexOf(".");
    if (lastDot === -1) break;
    const ext = base.slice(lastDot + 1).toLowerCase();
    if (IMAGE_EXTS.has(ext) || ext === "mp4" || ext === "mov" || ext === "avi") {
      base = base.slice(0, lastDot);
    } else {
      break;
    }
  }
  base = base.replace(/\s*\(\d+\)\s*$/, "").trim();
  const normalized = norm(base);
  for (const prefix of SKIP_PREFIXES) {
    if (normalized.startsWith(prefix)) return null;
  }
  if (!/[a-z]/.test(normalized)) return null;
  return normalized;
}

/** Slugify a name for use as a filename */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Split a name into firstName + lastName (best-effort for 2+ words) */
function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  const firstName = parts.slice(0, -1).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
  const lastName = parts[parts.length - 1].charAt(0).toUpperCase() + parts[parts.length - 1].slice(1);
  return { firstName, lastName };
}

async function main() {
  fs.mkdirSync(DEST_DIR, { recursive: true });

  // Load all active members with their profiles
  const members = await prisma.member.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      profile: { select: { id: true, memberPhotoUrl: true } },
    },
  });

  // Get the first chapter (for creating new members)
  const chapter = await prisma.chapter.findFirst({ select: { id: true, name: true } });
  if (!chapter) {
    console.error("No chapter found in DB — cannot create new members.");
    process.exit(1);
  }
  console.log(`Using chapter: ${chapter.name} (${chapter.id})`);

  // Build normalized name → member map (with and without title prefix)
  const nameToMember = new Map<string, (typeof members)[0]>();
  for (const m of members) {
    const full = norm(`${m.firstName} ${m.lastName}`);
    nameToMember.set(full, m);
    // Also strip title from member name (in case DB has "Dr Chirag Shah")
    nameToMember.set(stripTitle(full), m);
    // Index by first name only
    const first = norm(m.firstName);
    if (!nameToMember.has(first)) nameToMember.set(first, m);
  }

  const files = fs.readdirSync(SOURCE_DIR);

  const results = {
    imported: [] as string[],
    replaced: [] as string[],
    created: [] as string[],
    skipped: [] as string[],
    duplicate: [] as string[],
  };

  const seenMemberIds = new Set<string>();

  for (const file of files) {
    const srcPath = path.join(SOURCE_DIR, file);
    if (!fs.statSync(srcPath).isFile()) continue;

    // Determine extension
    const lastDot = file.lastIndexOf(".");
    let ext = lastDot !== -1 ? file.slice(lastDot + 1).toLowerCase() : "";

    if (!IMAGE_EXTS.has(ext)) {
      const detected = detectExtByMagic(srcPath);
      if (detected) {
        ext = detected;
      } else {
        results.skipped.push(`${file} (not an image)`);
        continue;
      }
    }

    const rawGuess = nameFromFilename(file);
    if (!rawGuess) {
      results.skipped.push(`${file} (no recognisable name)`);
      continue;
    }

    // Apply manual corrections for known typos
    const nameGuess = NAME_CORRECTIONS[rawGuess] ?? rawGuess;
    const strippedGuess = stripTitle(nameGuess);

    // Try exact match (original, then stripped, then corrected)
    let member = nameToMember.get(nameGuess) ?? nameToMember.get(strippedGuess);

    // Fuzzy: try both original nameGuess and strippedGuess against all DB keys
    if (!member) {
      for (const guess of [nameGuess, strippedGuess]) {
        for (const [key, m] of nameToMember.entries()) {
          if (guess.startsWith(key) || key.startsWith(guess)) {
            member = m;
            break;
          }
        }
        if (member) break;
      }
    }

    // Still no match → create a new Member in the DB
    if (!member) {
      const { firstName, lastName } = splitName(stripTitle(nameGuess));
      const newMember = await prisma.member.create({
        data: {
          id: randomUUID(),
          chapterId: chapter.id,
          firstName,
          lastName,
          email: `pending-${randomUUID()}@import.local`,
          company: "",
          category: "",
          joinDate: new Date(),
          status: "ACTIVE",
        },
      });

      // Copy photo
      const destFilename = `${slugify(`${firstName} ${lastName}`)}.${ext}`;
      const destPath = path.join(DEST_DIR, destFilename);
      fs.copyFileSync(srcPath, destPath);
      const photoUrl = `/uploads/members/${destFilename}`;

      await prisma.memberProfile.create({
        data: { memberId: newMember.id, memberPhotoUrl: photoUrl },
      });

      results.created.push(
        `${file} → NEW member created: ${firstName} ${lastName} (${photoUrl})`
      );
      continue;
    }

    // Duplicate in this batch
    if (seenMemberIds.has(member.id)) {
      results.duplicate.push(
        `${file} → ${member.firstName} ${member.lastName} (already matched by another file in this batch)`
      );
      continue;
    }
    seenMemberIds.add(member.id);

    // Copy photo (overwrite if exists)
    const destFilename = `${slugify(`${member.firstName} ${member.lastName}`)}.${ext}`;
    const destPath = path.join(DEST_DIR, destFilename);
    fs.copyFileSync(srcPath, destPath);
    const photoUrl = `/uploads/members/${destFilename}`;

    const hadPhoto = !!member.profile?.memberPhotoUrl;

    await prisma.memberProfile.upsert({
      where: { memberId: member.id },
      create: { memberId: member.id, memberPhotoUrl: photoUrl },
      update: { memberPhotoUrl: photoUrl },
    });

    if (hadPhoto) {
      results.replaced.push(
        `${file} → ${member.firstName} ${member.lastName} (replaced: ${member.profile!.memberPhotoUrl} → ${photoUrl})`
      );
    } else {
      results.imported.push(
        `${file} → ${member.firstName} ${member.lastName} (${photoUrl})`
      );
    }
  }

  // ── Report ──────────────────────────────────────────────────────
  console.log("\n✅ IMPORTED NEW (" + results.imported.length + ")");
  results.imported.forEach((r) => console.log("  ", r));

  console.log("\n🔄 REPLACED EXISTING (" + results.replaced.length + ")");
  results.replaced.forEach((r) => console.log("  ", r));

  console.log("\n🆕 CREATED NEW MEMBER (" + results.created.length + ")");
  results.created.forEach((r) => console.log("  ", r));

  if (results.duplicate.length) {
    console.log("\n⚠️  DUPLICATE IN BATCH (skipped) (" + results.duplicate.length + ")");
    results.duplicate.forEach((r) => console.log("  ", r));
  }

  if (results.skipped.length) {
    console.log("\n⏭️  SKIPPED (" + results.skipped.length + ")");
    results.skipped.forEach((r) => console.log("  ", r));
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
