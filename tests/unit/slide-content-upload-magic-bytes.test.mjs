// Magic-byte / minimum-size validation for slide-content uploads.
//
// 2026-05-09 incident: a Mac user uploaded a `.pptx` file via the Add Slide
// flow. What actually reached the server was a 299-byte AppleDouble sidecar
// (resource fork carrying com.apple.quarantine + com.google.drivefs.item-id
// xattrs), NOT the real presentation. validateUpload() accepted it because
// the MIME was either application/vnd…presentation or application/octet-
// stream + .pptx extension — neither check inspected the bytes. Result:
// PowerPoint failed to open the bundled file with "found a problem with
// content" the moment the deck's hyperlink fired.
//
// The fix is a byte-level check: a real .pptx must start with PK\x03\x04
// (zip local-file-header magic) and be larger than the smallest plausible
// pptx (just under 10 KB by python-pptx's empty-presentation baseline).
// Same defence applies to .pptx slides, JPEG/PNG/GIF/WebP images, and
// MP4/WebM/MOV videos so future Mac-uploaded sidecars can't slip through
// any upload field.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { validateUploadBytes } from "../../src/lib/uploads/slide-content-upload.mjs";

const PK = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const APPLE_DOUBLE = Buffer.from([0x00, 0x05, 0x16, 0x07]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const GIF87 = Buffer.from("GIF87a", "ascii");
const GIF89 = Buffer.from("GIF89a", "ascii");
const WEBP_RIFF = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("WEBP", "ascii"),
]);
const ISOBMFF = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from("ftypmp42", "ascii"),
]);
const WEBM_EBML = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const MOV_FTYP = Buffer.concat([
  Buffer.from([0, 0, 0, 0x14]),
  Buffer.from("ftypqt  ", "ascii"),
]);

function pad(buf, totalSize) {
  // Pad a magic-byte fixture out to a plausible body size.
  if (buf.length >= totalSize) return buf;
  return Buffer.concat([buf, Buffer.alloc(totalSize - buf.length)]);
}

// Fixture size large enough to exercise the magic-bytes branch in isolation
// (i.e. above the pptx min-size floor in the validator). Keeps the magic
// fixture self-contained — the validator's actual constant lives in
// src/lib/uploads/slide-content-upload.mjs.
const PPTX_MIN_BYTES_FIXTURE = 12 * 1024;

// --- pptx ---

test("validateUploadBytes(pptx) accepts a real PK-prefixed pptx of plausible size", () => {
  const bytes = pad(PK, 20 * 1024);
  const r = validateUploadBytes(bytes, "pptx");
  assert.equal(r.ok, true);
});

test("validateUploadBytes(pptx) rejects an AppleDouble sidecar (the production bug)", () => {
  // 299 bytes is the exact size of the file the Mac user uploaded; we keep
  // the size + magic both wrong to mirror the real incident. Either guard
  // (too-small or wrong-magic) is acceptable as the rejection reason.
  const bytes = pad(APPLE_DOUBLE, 299);
  const r = validateUploadBytes(bytes, "pptx");
  assert.equal(r.ok, false);
  assert.equal(r.status, 415);
  assert.match(r.error, /\.pptx|too small|resource fork/i);
});

test("validateUploadBytes(pptx) rejects a plausibly-sized AppleDouble sidecar (magic check is independent of size)", () => {
  const bytes = pad(APPLE_DOUBLE, PPTX_MIN_BYTES_FIXTURE);
  const r = validateUploadBytes(bytes, "pptx");
  assert.equal(r.ok, false);
  assert.match(r.error, /not a valid \.pptx/i);
});

test("validateUploadBytes(pptx) rejects a PK file that's too small to be a real pptx", () => {
  const bytes = pad(PK, 1024); // below the ~10 KB floor
  const r = validateUploadBytes(bytes, "pptx");
  assert.equal(r.ok, false);
  assert.match(r.error, /too small/i);
});

test("validateUploadBytes(pptx) rejects bytes that aren't a zip at all", () => {
  const bytes = Buffer.from("This is not a presentation, just text.\n".repeat(500), "utf8");
  const r = validateUploadBytes(bytes, "pptx");
  assert.equal(r.ok, false);
});

// --- image ---

test("validateUploadBytes(image) accepts PNG / JPEG / GIF / WebP magic", () => {
  for (const fixture of [
    pad(PNG, 4096),
    pad(JPEG, 4096),
    pad(GIF87, 4096),
    pad(GIF89, 4096),
    pad(WEBP_RIFF, 4096),
  ]) {
    const r = validateUploadBytes(fixture, "image");
    assert.equal(r.ok, true, `should accept ${fixture.slice(0, 6).toString("hex")}`);
  }
});

test("validateUploadBytes(image) rejects an AppleDouble sidecar masquerading as image", () => {
  const r = validateUploadBytes(pad(APPLE_DOUBLE, 4096), "image");
  assert.equal(r.ok, false);
  assert.equal(r.status, 415);
});

test("validateUploadBytes(image) rejects empty / near-empty files", () => {
  const r = validateUploadBytes(Buffer.alloc(8), "image");
  assert.equal(r.ok, false);
});

// --- video ---

test("validateUploadBytes(video) accepts mp4 ftyp / WebM EBML / mov ftyp magic", () => {
  for (const fixture of [
    pad(ISOBMFF, 8192),
    pad(WEBM_EBML, 8192),
    pad(MOV_FTYP, 8192),
  ]) {
    const r = validateUploadBytes(fixture, "video");
    assert.equal(r.ok, true, `should accept ${fixture.slice(0, 16).toString("hex")}`);
  }
});

test("validateUploadBytes(video) rejects an AppleDouble sidecar masquerading as video", () => {
  const r = validateUploadBytes(pad(APPLE_DOUBLE, 8192), "video");
  assert.equal(r.ok, false);
});

// --- defensive ---

test("validateUploadBytes refuses unknown categories instead of falling open", () => {
  const r = validateUploadBytes(pad(PK, 20 * 1024), "audio");
  assert.equal(r.ok, false);
});

test("validateUploadBytes accepts an unknown category for caller compatibility when bytes parameter is null", () => {
  // Callers may invoke validateUploadBytes BEFORE the body is buffered (as a
  // type guard during build-time tests). Treat null bytes as "no opinion" so
  // we don't accidentally block the real I/O path.
  const r = validateUploadBytes(null, "pptx");
  assert.equal(r.ok, true);
});
