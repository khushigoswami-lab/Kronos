// Pins the new pieces added by the upload-compression MR:
//   - PPTX_MAX_BYTES bumped to 500 MB (was 250 MB)
//   - COMPRESS_WARN_THRESHOLD_BYTES exported at 100 MB (used by upload UIs)
//   - shouldCompressUpload(category) returns true ONLY for "pptx"
//
// Run with: npm run test:node -- slide-content-upload-compression

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  PPTX_MAX_BYTES,
  COMPRESS_WARN_THRESHOLD_BYTES,
  shouldTranscodeUpload,
  shouldCompressUpload,
  validateUpload,
} from "../../src/lib/uploads/slide-content-upload.mjs";

test("PPTX_MAX_BYTES is 500 MB (raised from 250 MB; auto-compression handles bloat)", () => {
  assert.equal(PPTX_MAX_BYTES, 500 * 1024 * 1024);
});

test("VIDEO_MAX_BYTES is 1 GB (C21: bumped from 600 MB to cover real meeting videos)", () => {
  assert.equal(VIDEO_MAX_BYTES, 1024 * 1024 * 1024);
});

test("IMAGE_MAX_BYTES is 50 MB (C21: bumped from 10 MB for high-res sponsor logos / backdrops)", () => {
  assert.equal(IMAGE_MAX_BYTES, 50 * 1024 * 1024);
});

test("COMPRESS_WARN_THRESHOLD_BYTES is 100 MB", () => {
  assert.equal(COMPRESS_WARN_THRESHOLD_BYTES, 100 * 1024 * 1024);
});

test("shouldCompressUpload returns true ONLY for pptx", () => {
  assert.equal(shouldCompressUpload("pptx"), true);
  assert.equal(shouldCompressUpload("video"), false);
  assert.equal(shouldCompressUpload("image"), false);
  assert.equal(shouldCompressUpload("nope"), false);
});

test("shouldTranscodeUpload returns true ONLY for video (regression guard)", () => {
  assert.equal(shouldTranscodeUpload("video"), true);
  assert.equal(shouldTranscodeUpload("pptx"), false);
  assert.equal(shouldTranscodeUpload("image"), false);
});

test("validator accepts a 400 MB pptx (under new 500 MB cap)", () => {
  const result = validateUpload({
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    size: 400 * 1024 * 1024,
    fileName: "deck.pptx",
    fieldKey: "asset",
  });
  assert.equal(result.ok, true);
  assert.equal(result.category, "pptx");
});

test("validator rejects a 600 MB pptx (over new 500 MB cap) with 413", () => {
  const result = validateUpload({
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    size: 600 * 1024 * 1024,
    fileName: "huge.pptx",
    fieldKey: "asset",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.match(result.error, /Maximum for pptx: 500 MB/);
});
