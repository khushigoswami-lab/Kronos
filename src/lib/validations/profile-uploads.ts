/**
 * Shared validation constants for member profile uploads.
 *
 * Used by `/api/profile/upload` and the `scripts/set-member-intro-media.ts`
 * admin CLI so both paths enforce the same rules.
 */

export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "svg"] as const;
const MEMBER_IMAGE_EXTENSIONS = IMAGE_EXTENSIONS.filter((ext) => ext !== "svg");
export const VIDEO_EXTENSIONS = ["mp4", "webm", "mov"] as const;

const SVG_UPLOAD_ERROR = "SVG uploads are not supported for member photos or logos. Export the image as PNG or JPG and upload it again.";

export class SvgUploadError extends Error {
  constructor() {
    super(SVG_UPLOAD_ERROR);
    this.name = "SvgUploadError";
  }
}

/** Member photo/logo guard; product and video rules are deliberately separate. */
export function memberImageSvgError(
  file: Pick<File, "name" | "type">,
  bytes?: Uint8Array,
): string | null {
  const extension = file.name.trim().split(".").pop()?.toLowerCase();
  const mimeType = file.type.split(";")[0].trim().toLowerCase();
  if (extension === "svg" || extension === "svgz" || /^(?:image|text)\/svg(?:\+xml)?$/.test(mimeType)) {
    return SVG_UPLOAD_ERROR;
  }

  if (bytes) {
    // Scan the complete XML rather than a short header: comments/DOCTYPE can
    // precede the root. Removing NULs also exposes ASCII markup in UTF-16/32;
    // the optional replacement pair accounts for their byte-order marks.
    const text = Buffer.from(bytes).toString("utf8").replace(/\0/g, "");
    // Conservatively accept any bounded XML prefix token here, including all
    // Unicode XML Name characters, rather than ASCII-only JavaScript \w.
    if (/^\s*(?:\uFFFD{2})?\s*</.test(text) && /<(?:[^\s<>/:]+:)?svg(?=[\s/>])/iu.test(text)) {
      return SVG_UPLOAD_ERROR;
    }
  }
  return null;
}

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const MAX_LOGO_SIZE = 5 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024;

export const MAX_PRODUCT_PHOTOS = 8;

export type ProfileUploadKind = "member-photo" | "company-logo" | "product-video" | "product-photo";

interface ProfileUploadConfig {
  allowedExts: readonly string[];
  maxSize: number;
  folder: string;
}

export function profileUploadConfig(kind: ProfileUploadKind): ProfileUploadConfig {
  switch (kind) {
    case "member-photo":
      return { allowedExts: MEMBER_IMAGE_EXTENSIONS, maxSize: MAX_IMAGE_SIZE, folder: "profile/photos" };
    case "company-logo":
      return { allowedExts: MEMBER_IMAGE_EXTENSIONS, maxSize: MAX_LOGO_SIZE, folder: "profile/logos" };
    case "product-video":
      return { allowedExts: VIDEO_EXTENSIONS, maxSize: MAX_VIDEO_SIZE, folder: "profile/videos" };
    case "product-photo":
      return { allowedExts: IMAGE_EXTENSIONS, maxSize: MAX_IMAGE_SIZE, folder: "profile/products" };
  }
}
