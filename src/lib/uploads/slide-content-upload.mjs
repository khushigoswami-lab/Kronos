// Pure validation helper for slide-content file uploads.
// No I/O, no framework deps — fully testable with node:test.

export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const VIDEO_MIMES = ["video/mp4", "video/webm", "video/quicktime"];
export const PPTX_MIMES = [
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const VIDEO_MAX_BYTES = 600 * 1024 * 1024; // 600 MB (covers high-res anthem-style videos up to ~485 MB observed in real meeting decks)
export const PPTX_MAX_BYTES = 500 * 1024 * 1024; // 500 MB. Larger ceiling than 250 MB because /compress-pptx auto-shrinks oversized image bloat after upload. Truly massive (>500 MB) decks usually have embedded videos that won't shrink either way.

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

/**
 * Validate an upload request.
 * @param {{mime?: string, size?: number, fileName?: string, fieldKey?: string}} input
 * @returns {{ok: true, category: "image"|"video", maxBytes: number, ext: string}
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
      typeof fileName === "string" &&
      fileName.toLowerCase().endsWith(".pptx"));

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

  // Size check
  if (typeof size === "number" && size > maxBytes) {
    const maxMB = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      status: 413,
      error: `File too large. Maximum for ${category}: ${maxMB} MB`,
    };
  }

  const ext = extractExt(fileName);
  return { ok: true, category, maxBytes, ext };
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
