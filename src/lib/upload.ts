import fs from "fs";
import path from "path";
import mime from "mime-types";
import { memberImageSvgError, SvgUploadError } from "@/lib/validations/profile-uploads";

export { SvgUploadError } from "@/lib/validations/profile-uploads";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export type FileCategory = "photo" | "logo" | "video" | "product";

const ALLOWED_TYPES: Record<FileCategory, string[]> = {
  photo: ["image/jpeg", "image/png", "image/webp"],
  logo: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  product: ["image/jpeg", "image/png", "image/webp", "image/gif"],
};

// Exported so that src/lib/__tests__/upload-runtime-caps.test.ts can pin
// the linkage to slide-content-upload.mjs (single source of truth for caps).
export const MAX_SIZES: Record<FileCategory, number> = {
  photo: 5 * 1024 * 1024, // 5 MB (UX guardrail — member portraits don't need 50 MB raws)
  logo: 5 * 1024 * 1024, // 5 MB (same — chapter/sponsor logos)
  // Must equal VIDEO_MAX_BYTES in src/lib/uploads/slide-content-upload.mjs.
  // Public-profile videos go through the same /transcode-video shrink
  // pipeline now (see src/app/api/public/[token]/upload/route.ts).
  // C21 (N4): bumped 600 MB → 1 GB to match the slide-content cap after
  // the M10 desync confused users uploading 700 MB sponsor reels.
  video: 1024 * 1024 * 1024, // 1 GB
  product: 10 * 1024 * 1024, // 10 MB (product/service photos — slightly larger than portraits)
};

/**
 * Validates a file against category constraints.
 * Returns an error string if invalid, or null if valid.
 */
export function validateFile(
  file: File,
  category: FileCategory
): string | null {
  const allowed = ALLOWED_TYPES[category];
  if (!allowed) {
    return `Unknown file category: ${category}`;
  }

  if (category === "photo" || category === "logo") {
    const svgError = memberImageSvgError(file);
    if (svgError) return svgError;
  }

  if (!allowed.includes(file.type)) {
    return `Invalid file type "${file.type}" for ${category}. Allowed: ${allowed.join(", ")}`;
  }

  const maxSize = MAX_SIZES[category];
  if (file.size > maxSize) {
    const maxMB = Math.round(maxSize / (1024 * 1024));
    return `File too large. Maximum size for ${category} is ${maxMB}MB`;
  }

  return null;
}

/**
 * Saves a file to disk with versioned filename.
 * Returns the URL path (e.g. /uploads/chapterId/memberId/photo-v1.jpg).
 */
export async function saveFile(
  file: File,
  chapterId: string,
  memberId: string,
  category: FileCategory,
  index?: number
): Promise<string> {
  const isMemberImage = category === "photo" || category === "logo";
  if (isMemberImage && memberImageSvgError(file)) throw new SvgUploadError();
  const buffer = Buffer.from(await file.arrayBuffer());
  if (isMemberImage && memberImageSvgError(file, buffer)) throw new SvgUploadError();

  // Determine directory
  const baseDir =
    category === "product"
      ? path.join(UPLOAD_DIR, chapterId, memberId, "products")
      : path.join(UPLOAD_DIR, chapterId, memberId);

  // Ensure directory exists
  await fs.promises.mkdir(baseDir, { recursive: true });

  // Determine extension from mime type
  const ext = mime.extension(file.type) || "bin";

  // Determine filename prefix
  const prefix = category === "product" && index !== undefined ? `${index}` : category;

  // A directory scan alone races: concurrent uploads can all choose v1 and
  // overwrite one another. Reserve candidates with O_EXCL ("wx") and retry
  // from fresh directory state. Historical files are never pruned because an
  // accepted or snapshotted profile can still refer to any version.
  const versionPattern = new RegExp(`^${prefix}-v(\\d+)\\.`);

  for (let attempt = 0; attempt < 64; attempt += 1) {
    const entries = await fs.promises.readdir(baseDir);
    const highestVersion = entries.reduce((highest, entry) => {
      const match = entry.match(versionPattern);
      return match ? Math.max(highest, Number.parseInt(match[1], 10)) : highest;
    }, 0);
    const filename = `${prefix}-v${highestVersion + 1}.${ext}`;
    const filePath = path.join(baseDir, filename);

    try {
      const handle = await fs.promises.open(filePath, "wx");
      try {
        await handle.writeFile(buffer);
      } finally {
        await handle.close();
      }
      return category === "product"
        ? `/uploads/${chapterId}/${memberId}/products/${filename}`
        : `/uploads/${chapterId}/${memberId}/${filename}`;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }

  throw new Error("Unable to reserve a unique upload path after 64 attempts");
}
