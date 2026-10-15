// Pure validation helper for slide-content file uploads.
// No I/O, no framework deps — fully testable with node:test.

export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const VIDEO_MIMES = ["video/mp4", "video/webm", "video/quicktime"];
export const PPTX_MIMES = [
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];

export const IMAGE_MAX_BYTES = 50 * 1024 * 1024; // 50 MB (C21: bumped from 10 MB for high-res sponsor logos / backdrops)
export const VIDEO_MAX_BYTES = 1024 * 1024 * 1024; // 1 GB (C21: bumped from 600 MB — real meeting videos hit 450-500 MB; 1 GB gives headroom)
export const PPTX_MAX_BYTES = 500 * 1024 * 1024; // 500 MB. /compress-pptx auto-shrinks oversized image bloat after upload.

// Files larger than this trigger the inline "will be auto-compressed" warning
// in the upload UI. Threshold is the same for video + pptx because both go
// through their own server-side compressor (transcode-video / compress-pptx).
export const COMPRESS_WARN_THRESHOLD_BYTES = 100 * 1024 * 1024; // 100 MB

export const FIELD_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/;

// Same character set as FIELD_KEY_PATTERN — used to validate chapterId/slideId
// dynamic-route segments before they're used in filesystem paths.
export const PATH_SEGMENT_PATTERN = /^[a-zA-Z0-9_-]+$/;
export function isSafePathSegment(s) {
  return typeof s === "string" && PATH_SEGMENT_PATTERN.test(s);
}

/**
 * Extract a lowercased file extension from a filename, or "bin" if none.
 */
function extractExt(fileName) {
  if (typeof fileName !== "string" || fileName.length === 0) {
    return "bin";
  }
  const parts = fileName.split(".");
  if (parts.length < 2) return "bin";
  const last = parts[parts.length - 1];
  if (!last) return "bin";
  return last.toLowerCase();
}

export const FORBIDDEN_OFFICE_EXTS = new Set([
  "ppt",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "pdf",
  "pps",
  "ppsx",
  "key",
  "pages",
  "numbers",
]);

/**
 * Validate an upload request.
 * @param {{mime?: string, size?: number, fileName?: string, fieldKey?: string}} input
 * @returns {{ok: true, category: "image"|"video"|"pptx", maxBytes: number, ext: string}
 *         | {ok: false, status: 400|413|415, error: string}}
 */
export function validateUpload({ mime, size, fileName, fieldKey }) {
  // Missing file: no MIME means no file came through.
  if (!mime || typeof mime !== "string") {
    return { ok: false, status: 400, error: "File is required" };
  }

  // fieldKey: must match the safe pattern (path-injection guard).
  if (typeof fieldKey !== "string" || !FIELD_KEY_PATTERN.test(fieldKey)) {
    return {
      ok: false,
      status: 400,
      error: "Invalid fieldKey: must match ^[a-zA-Z0-9_-]+$",
    };
  }

  const rawExt = extractExt(fileName);
  if (fieldKey === "pptx_path" && FORBIDDEN_OFFICE_EXTS.has(rawExt)) {
    return {
      ok: false,
      status: 400,
      error: "This is not a .pptx file",
    };
  }

  if (typeof size !== "number" || size <= 0) {
    return { ok: false, status: 400, error: "File is empty or size is invalid" };
  }

  // MIME → category. .pptx is special: browsers inconsistently send either
  // the proper openxml mime or application/octet-stream, so we also accept
  // octet-stream when the filename ends in .pptx (extension guard).
  let category;
  let maxBytes;
  const looksLikePptx =
    PPTX_MIMES.includes(mime) ||
    (mime === "application/octet-stream" &&
      (fieldKey === "pptx_path" ||
        (typeof fileName === "string" &&
          fileName.toLowerCase().endsWith(".pptx"))));

  if (IMAGE_MIMES.includes(mime)) {
    category = "image";
    maxBytes = IMAGE_MAX_BYTES;
  } else if (VIDEO_MIMES.includes(mime)) {
    category = "video";
    maxBytes = VIDEO_MAX_BYTES;
  } else if (looksLikePptx) {
    category = "pptx";
    maxBytes = PPTX_MAX_BYTES;
  } else {
    return {
      ok: false,
      status: 415,
      error: `Unsupported MIME type: ${mime}`,
    };
  }

  // Presentation fields must reach byte validation as PPTX, never as media
  // subsequently renamed .pptx. MIME spoofing is checked by validateUploadBytes.
  if (fieldKey === "pptx_path" && category !== "pptx") {
    return { ok: false, status: 415, error: "This field requires a .pptx presentation" };
  }

  // Size check
  if (typeof size === "number" && size > maxBytes) {
    const maxMB = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      status: 413,
      error: `File too large. Maximum for ${category}: ${maxMB} MB`,
    };
  }

  let ext = rawExt;
  if (fieldKey === "pptx_path") {
    ext = "pptx";
  }
  return { ok: true, category, maxBytes, ext };
}

// 2026-05-09 incident: a Mac user's "pptx" upload turned out to be a 299-byte
// AppleDouble sidecar (xattr metadata, not the real presentation). MIME +
// extension checks happily accepted it; PowerPoint failed at hyperlink time
// with "found a problem with content". The file's first 4 bytes were
// 00 05 16 07 (AppleDouble magic), not 50 4B 03 04 (zip / pptx magic).
// Layered defence below: read the first kilobyte of the body, confirm a
// known magic for the declared category, and reject anything implausibly
// small. Each fixture / threshold below is anchored to an actual format
// spec, not a guess.
const PPTX_MIN_BYTES = 6 * 1024; // an empty python-pptx output is ~10 KB; we leave headroom.
const IMAGE_MIN_BYTES = 32; // smaller than a 1×1 GIF89a (35 bytes) is suspect.
const VIDEO_MIN_BYTES = 256; // ftyp + minimal moov header land north of this.

const MAGIC = {
  // pptx is a zip; the first local-file-header is always PK\x03\x04.
  pptx: [Buffer.from([0x50, 0x4b, 0x03, 0x04])],
  image: [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG
    Buffer.from([0xff, 0xd8, 0xff]), // JPEG (any subtype)
    Buffer.from("GIF87a", "ascii"),
    Buffer.from("GIF89a", "ascii"),
    // RIFF....WEBP — the 4-byte size between the two markers is variable.
    // We detect WebP via a separate path below.
  ],
  video: [
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), // WebM / Matroska EBML
    // mp4 / mov use ftyp at offset 4 (size varies); detected separately below.
  ],
};

function startsWithAny(buf, magics) {
  for (const m of magics) {
    if (buf.length >= m.length && buf.slice(0, m.length).equals(m)) return true;
  }
  return false;
}

function looksLikeWebP(buf) {
  if (buf.length < 12) return false;
  return (
    buf.slice(0, 4).toString("ascii") === "RIFF" &&
    buf.slice(8, 12).toString("ascii") === "WEBP"
  );
}

function looksLikeIsobmff(buf) {
  if (buf.length < 12) return false;
  return buf.slice(4, 8).toString("ascii") === "ftyp";
}

/**
 * Inspect the first bytes of an uploaded body and confirm they match a known
 * magic for the declared category, plus a size floor below which the file
 * cannot plausibly be valid. Pass `bytes = null` to skip — kept open as a
 * caller convenience for build-time scaffolding that lacks the body.
 *
 * Categories: "pptx" | "image" | "video". Anything else returns ok:false so
 * a stray category can never accidentally fall through.
 *
 * @param {Buffer | Uint8Array | null} bytes — the head of the request body
 * @param {"pptx"|"image"|"video"|string} category — from validateUpload()
 * @returns {{ok: true} | {ok: false, status: 415, error: string}}
 */
export function validateUploadBytes(bytes, category) {
  if (bytes === null || bytes === undefined) return { ok: true };
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);

  if (category === "pptx") {
    if (buf.length < PPTX_MIN_BYTES) {
      return {
        ok: false,
        status: 415,
        error: `Upload is too small to be a real .pptx (${buf.length} bytes). The file may be a Mac resource fork — re-save the presentation and re-upload.`,
      };
    }
    if (!startsWithAny(buf, MAGIC.pptx)) {
      return {
        ok: false,
        status: 415,
        error: "Upload is not a valid .pptx (zip header missing). The file may be a Mac resource fork or a different format renamed to .pptx — re-save the presentation and re-upload.",
      };
    }
    return { ok: true };
  }

  if (category === "image") {
    if (buf.length < IMAGE_MIN_BYTES) {
      return { ok: false, status: 415, error: "Image is too small to be a real photo." };
    }
    if (!startsWithAny(buf, MAGIC.image) && !looksLikeWebP(buf)) {
      return { ok: false, status: 415, error: "Upload bytes don't match any supported image format (PNG / JPEG / GIF / WebP)." };
    }
    return { ok: true };
  }

  if (category === "video") {
    if (buf.length < VIDEO_MIN_BYTES) {
      return { ok: false, status: 415, error: "Video is too small to be a real recording." };
    }
    if (!startsWithAny(buf, MAGIC.video) && !looksLikeIsobmff(buf)) {
      return { ok: false, status: 415, error: "Upload bytes don't match any supported video format (MP4 / WebM / MOV)." };
    }
    return { ok: true };
  }

  return { ok: false, status: 415, error: `Unknown category: ${category}` };
}

/**
 * Build a safe filename: "{fieldKey}-{uuid}.{ext}" (extension lowercased).
 * UUID is injected so callers can use crypto.randomUUID() (and tests can pin it).
 */
export function buildFilename({ fieldKey, ext, uuid }) {
  const safeExt = (typeof ext === "string" && ext.length > 0 ? ext : "bin").toLowerCase();
  return `${fieldKey}-${uuid}.${safeExt}`;
}

/**
 * Should an upload of this category be sent to ppt-service for re-encoding?
 *
 * Videos always — anthems and sponsor reels arrive at mastering bitrate
 * (50+ Mbps) and we need them around 5 Mbps for meeting playback. Images
 * are already light. .pptx files are arbitrary bytes — re-encoding makes
 * no sense.
 */
export function shouldTranscodeUpload(category) {
  return category === "video";
}

/**
 * Should an upload of this category be sent to ppt-service /compress-pptx
 * for image-bloat reduction?
 *
 * Only .pptx — the endpoint walks `ppt/media/*` and downsamples oversized
 * embedded images (max 1920px, JPEG q85). Result is in-place atomic replace
 * only when smaller (same safety belt as transcode-video).
 */
export function shouldCompressUpload(category) {
  return category === "pptx";
}
