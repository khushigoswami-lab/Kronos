import fs from "fs";
import path from "path";
import mime from "mime-types";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_VERSIONS = 3;

export type FileCategory = "photo" | "logo" | "video" | "product";

const ALLOWED_TYPES: Record<FileCategory, string[]> = {
  photo: ["image/jpeg", "image/png", "image/webp", "image/svg+xml"],
  logo: ["image/jpeg", "image/png", "image/webp", "image/svg+xml"],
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

  // Find next version number by scanning existing files
  let existingFiles: string[] = [];
  try {
    const dirEntries = await fs.promises.readdir(baseDir);
    const regex = new RegExp(`^${prefix}-v(\\d+)\\.`);
    existingFiles = dirEntries.filter((f) => regex.test(f));
  } catch {
    existingFiles = [];
  }

  // Extract version numbers
  const versions = existingFiles
    .map((f) => {
      const match = f.match(new RegExp(`^${prefix}-v(\\d+)\\.`));
      return match ? parseInt(match[1], 10) : 0;
    })
    .sort((a, b) => a - b);

  const nextVersion = versions.length > 0 ? versions[versions.length - 1] + 1 : 1;

  // Build filename
  const filename = `${prefix}-v${nextVersion}.${ext}`;
  const filePath = path.join(baseDir, filename);

  // Write file to disk
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.promises.writeFile(filePath, buffer);

  // Clean up old versions beyond MAX_VERSIONS
  const allVersionFiles = [...existingFiles, filename]
    .map((f) => {
      const match = f.match(new RegExp(`^${prefix}-v(\\d+)\\.`));
      return match ? { file: f, version: parseInt(match[1], 10) } : null;
    })
    .filter(Boolean) as { file: string; version: number }[];

  allVersionFiles.sort((a, b) => a.version - b.version);

  if (allVersionFiles.length > MAX_VERSIONS) {
    const toDelete = allVersionFiles.slice(0, allVersionFiles.length - MAX_VERSIONS);
    for (const item of toDelete) {
      const deletePath = path.join(baseDir, item.file);
      try {
        await fs.promises.unlink(deletePath);
      } catch {
        // file may already be removed or inaccessible
      }
    }
  }

  // Build URL path
  const relativePath =
    category === "product"
      ? `/uploads/${chapterId}/${memberId}/products/${filename}`
      : `/uploads/${chapterId}/${memberId}/${filename}`;

  return relativePath;
}

/**
 * Deletes a file by its URL path (e.g. /uploads/chapterId/memberId/photo-v1.jpg).
 */
export function deleteFile(urlPath: string): boolean {
  // Strip leading /uploads/ to get relative path
  const relative = urlPath.replace(/^\/uploads\//, "");
  const filePath = path.join(UPLOAD_DIR, relative);

  // Prevent path traversal
  const resolved = path.resolve(filePath);
  const uploadRoot = path.resolve(UPLOAD_DIR);
  if (!resolved.startsWith(uploadRoot)) {
    return false;
  }

  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
    return true;
  }

  return false;
}
