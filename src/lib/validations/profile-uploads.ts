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
    // XML bytes must be decoded before examining names: treating UTF-16 as
    // UTF-8 can turn a Unicode prefix's low byte into another ':' separator.
    const buffer = Buffer.from(bytes);
    const asciiXmlStart = (byte: number) => [0x3c, 0x20, 0x09, 0x0a, 0x0d].includes(byte);
    const [a, b, c, d] = buffer;
    // UTF-32/UCS-4 (including unusual byte orders) and EBCDIC are unsupported.
    // Their signatures cannot be raster images; fail closed instead of guessing.
    if ((a === 0 && b === 0 && ((c === 0 && asciiXmlStart(d)) || (asciiXmlStart(c) && d === 0) ||
          (c === 0xfe && d === 0xff) || (c === 0xff && d === 0xfe))) ||
        (a === 0xff && b === 0xfe && c === 0 && d === 0) ||
        (asciiXmlStart(a) && b === 0 && c === 0) || (a === 0 && asciiXmlStart(b) && c === 0 && d === 0) ||
        (a === 0x4c && b === 0x6f && c === 0xa7 && d === 0x94)) {
      return SVG_UPLOAD_ERROR;
    }
    let encoding = "utf-8";
    if ((a === 0xff && b === 0xfe) || (asciiXmlStart(a) && b === 0)) encoding = "utf-16le";
    else if ((a === 0xfe && b === 0xff) || (a === 0 && asciiXmlStart(b))) encoding = "utf-16be";

    // Leave raster bytes alone. For XML candidates, reject malformed sequences
    // rather than silently replacing characters and inspecting a different name.
    const xmlCandidate = encoding !== "utf-8" || /^\s*</u.test(buffer.toString("utf8"));
    if (!xmlCandidate) return null;
    let text: string;
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
    } catch {
      return SVG_UPLOAD_ERROR;
    }
    if (text.includes("\0")) return SVG_UPLOAD_ERROR;
    const declaredEncoding = /^\s*<\?xml\s[^?]*\bencoding\s*=\s*["']([^"']+)["']/iu.exec(text)?.[1].toLowerCase();
    if (declaredEncoding && declaredEncoding !== encoding &&
        !(declaredEncoding === "utf-16" && encoding.startsWith("utf-16"))) {
      return SVG_UPLOAD_ERROR;
    }
    // Scan the complete XML: comments/DOCTYPE can precede the SVG root.
    // Conservatively accept any bounded XML prefix token here, including all
    // Unicode XML Name characters, rather than ASCII-only JavaScript \w.
    if (/^\s*</u.test(text) && /<(?:[^\s<>/:]+:)?svg(?=[\s/>])/iu.test(text)) {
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
