/**
 * Admin CLI — attach intro video and/or product photos to a member's profile
 * without going through the OTP-gated profile page.
 *
 * Files are copied into `public/uploads/profile/...` and the resulting URLs
 * are written straight to `MemberProfile` (no ProfileSubmission review).
 * Re-running with the same source file hashes is a no-op.
 *
 * Usage:
 *   npx tsx scripts/set-member-intro-media.ts \
 *     --member-id <uuid> \
 *     [--video /host/path/to/clip.mp4] \
 *     [--photos /host/p1.jpg,/host/p2.png,...]
 */

import { PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "crypto";
import { copyFile, mkdir, readFile, stat } from "fs/promises";
import path from "path";
import {
  MAX_PRODUCT_PHOTOS,
  profileUploadConfig,
  type ProfileUploadKind,
} from "@/lib/validations/profile-uploads";

const prisma = new PrismaClient();

interface Args {
  memberId?: string;
  video?: string;
  photos?: string[];
}

function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--member-id") out.memberId = argv[++i];
    else if (a === "--video") out.video = argv[++i];
    else if (a === "--photos") out.photos = argv[++i].split(",").map((p) => p.trim()).filter(Boolean);
  }
  return out;
}

function usage(msg?: string): never {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error(
    "Usage: npx tsx scripts/set-member-intro-media.ts --member-id <uuid> [--video <path>] [--photos <path1,path2,...>]"
  );
  process.exit(1);
}

async function hashFile(p: string): Promise<string> {
  const buf = await readFile(p);
  return createHash("sha256").update(buf).digest("hex");
}

async function validateAndPrepare(src: string, kind: ProfileUploadKind): Promise<{ ext: string }> {
  const cfg = profileUploadConfig(kind);
  const ext = path.extname(src).slice(1).toLowerCase();
  if (!ext || !cfg.allowedExts.includes(ext)) {
    throw new Error(
      `${src}: invalid extension (.${ext || "<none>"}). Allowed: ${cfg.allowedExts.join(", ")}`
    );
  }
  const st = await stat(src);
  if (!st.isFile()) throw new Error(`${src}: not a regular file`);
  if (st.size === 0) throw new Error(`${src}: empty file`);
  if (st.size > cfg.maxSize) {
    const maxMB = Math.round(cfg.maxSize / (1024 * 1024));
    throw new Error(`${src}: ${Math.round(st.size / (1024 * 1024))} MB exceeds ${maxMB} MB limit`);
  }
  return { ext };
}

async function copyIntoUploads(
  src: string,
  kind: ProfileUploadKind,
  memberId: string,
  ext: string
): Promise<string> {
  const cfg = profileUploadConfig(kind);
  const uploadDir = path.join(process.cwd(), "public", "uploads", cfg.folder);
  await mkdir(uploadDir, { recursive: true });
  const filename = `${memberId}-${randomUUID()}.${ext}`;
  const dest = path.join(uploadDir, filename);
  await copyFile(src, dest);
  return `/uploads/${cfg.folder}/${filename}`;
}

async function existingUrlMatches(url: string | null | undefined, srcHash: string): Promise<boolean> {
  if (!url || !url.startsWith("/uploads/")) return false;
  const abs = path.join(process.cwd(), "public", url);
  try {
    const existing = await hashFile(abs);
    return existing === srcHash;
  } catch {
    return false;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.memberId) usage("--member-id is required");
  if (!args.video && (!args.photos || args.photos.length === 0)) {
    usage("provide at least one of --video or --photos");
  }
  if (args.photos && args.photos.length > MAX_PRODUCT_PHOTOS) {
    usage(`too many photos (${args.photos.length}); max ${MAX_PRODUCT_PHOTOS}`);
  }

  const profile = await prisma.memberProfile.findUnique({
    where: { memberId: args.memberId },
    select: { memberId: true, productServiceVideo: true, productPhotos: true },
  });
  if (!profile) {
    console.error(`No MemberProfile for member-id=${args.memberId}`);
    process.exit(2);
  }

  const update: { productServiceVideo?: string; productPhotos?: string[] } = {};

  if (args.video) {
    const { ext } = await validateAndPrepare(args.video, "product-video");
    const srcHash = await hashFile(args.video);
    if (await existingUrlMatches(profile.productServiceVideo, srcHash)) {
      console.log(`video: unchanged (hash matches ${profile.productServiceVideo})`);
    } else {
      const url = await copyIntoUploads(args.video, "product-video", args.memberId!, ext);
      update.productServiceVideo = url;
      console.log(`video: ${args.video} -> ${url}`);
    }
  }

  if (args.photos && args.photos.length > 0) {
    const existing = Array.isArray(profile.productPhotos)
      ? (profile.productPhotos as unknown as string[])
      : [];
    const next: string[] = [];
    for (let i = 0; i < args.photos.length; i++) {
      const src = args.photos[i];
      const { ext } = await validateAndPrepare(src, "product-photo");
      const srcHash = await hashFile(src);
      const matchIdx = await findHashMatchIndex(existing, srcHash);
      if (matchIdx >= 0) {
        next.push(existing[matchIdx]);
        console.log(`photo[${i}]: unchanged (hash matches ${existing[matchIdx]})`);
      } else {
        const url = await copyIntoUploads(src, "product-photo", args.memberId!, ext);
        next.push(url);
        console.log(`photo[${i}]: ${src} -> ${url}`);
      }
    }
    update.productPhotos = next;
  }

  if (Object.keys(update).length === 0) {
    console.log("No changes.");
    return;
  }

  await prisma.memberProfile.update({
    where: { memberId: args.memberId },
    data: update,
  });
  console.log(`Updated MemberProfile(memberId=${args.memberId}): ${Object.keys(update).join(", ")}`);
}

async function findHashMatchIndex(urls: string[], srcHash: string): Promise<number> {
  for (let i = 0; i < urls.length; i++) {
    if (await existingUrlMatches(urls[i], srcHash)) return i;
  }
  return -1;
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
