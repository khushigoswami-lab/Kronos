import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  IMAGE_MIMES,
  VIDEO_MIMES,
  IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  FIELD_KEY_PATTERN,
  validateUpload,
  validateUploadBytes,
  buildFilename,
  isSafePathSegment,
  shouldTranscodeUpload,
} from "../../src/lib/uploads/slide-content-upload.mjs";

const ONE_MB = 1024 * 1024;

test("a real PPTX passes MIME and body validation and keeps its presentation extension", () => {
  const bytes = readFileSync(new URL("../../ppt-service/static/assets/kronos_theme.pptx", import.meta.url));
  for (const fileName of ["deck.PPTX", "deck.bin", "deck"]) {
    const result = validateUpload({ mime: "application/octet-stream", size: bytes.length, fileName, fieldKey: "pptx_path" });
    assert.equal(result.ok, true);
    assert.equal(result.category, "pptx");
    assert.equal(result.ext, "pptx");
    assert.equal(validateUploadBytes(bytes, result.category).ok, true);
    assert.equal(buildFilename({ fieldKey: "pptx_path", ext: result.ext, uuid: "test-id" }), "pptx_path-test-id.pptx");
  }
});

for (const mime of [...IMAGE_MIMES, ...VIDEO_MIMES]) {
  for (const fileName of ["upload.png", "upload.mp4", "renamed.pptx", "no-extension"]) {
    test(`pptx_path rejects ${mime} named ${fileName} before storage naming`, () => {
      const result = validateUpload({ mime, size: ONE_MB, fileName, fieldKey: "pptx_path" });
      assert.equal(result.ok, false);
      assert.equal(result.status, 415);
      assert.match(result.error, /pptx/i);
      assert.equal(result.ext, undefined);
    });
  }
}

for (const mime of ["application/octet-stream", "application/vnd.openxmlformats-officedocument.presentationml.presentation"]) {
  test(`pptx_path rejects renamed image/video bodies declared as ${mime}`, () => {
    const result = validateUpload({ mime, size: ONE_MB, fileName: "renamed.pptx", fieldKey: "pptx_path" });
    assert.equal(result.ok, true);
    assert.equal(result.category, "pptx");
    for (const magic of [Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.from("....ftypisom")]) {
      const bytes = Buffer.alloc(8192);
      magic.copy(bytes);
      assert.equal(validateUploadBytes(bytes, result.category).ok, false);
    }
  });
}

// --- validateUpload: accepts each image MIME under the image size cap ---
for (const mime of IMAGE_MIMES) {
  test(`validateUpload accepts image MIME ${mime} under cap`, () => {
    const result = validateUpload({
      mime,
      size: 5 * ONE_MB,
      fileName: "photo.JPG",
      fieldKey: "logo",
    });
    assert.equal(result.ok, true);
    assert.equal(result.category, "image");
    assert.equal(result.maxBytes, IMAGE_MAX_BYTES);
    assert.equal(result.ext, "jpg");
  });
}

// --- validateUpload: accepts each video MIME under the video size cap ---
for (const mime of VIDEO_MIMES) {
  test(`validateUpload accepts video MIME ${mime} under cap`, () => {
    const result = validateUpload({
      mime,
      size: 50 * ONE_MB,
      fileName: "clip.MP4",
      fieldKey: "video_intro",
    });
    assert.equal(result.ok, true);
    assert.equal(result.category, "video");
    assert.equal(result.maxBytes, VIDEO_MAX_BYTES);
    assert.equal(result.ext, "mp4");
  });
}

// --- validateUpload: rejects unknown MIME with 415 ---
test("validateUpload rejects unknown MIME with 415", () => {
  const result = validateUpload({
    mime: "application/pdf",
    size: 1024,
    fileName: "doc.pdf",
    fieldKey: "doc",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 415);
  assert.ok(result.error);
});

// --- validateUpload: rejects oversize image with 413 ---
test("validateUpload rejects oversize image (>cap) with 413", () => {
  const result = validateUpload({
    mime: "image/jpeg",
    size: IMAGE_MAX_BYTES + 1,
    fileName: "huge.jpg",
    fieldKey: "logo",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.ok(result.error);
});

// --- validateUpload: rejects oversize video with 413 ---
test("validateUpload rejects oversize video (>cap) with 413", () => {
  const result = validateUpload({
    mime: "video/mp4",
    size: VIDEO_MAX_BYTES + 1,
    fileName: "huge.mp4",
    fieldKey: "video",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.ok(result.error);
});

// --- validateUpload: rejects missing file (mime undefined) with 400 ---
test("validateUpload rejects missing file (mime undefined) with 400", () => {
  const result = validateUpload({
    mime: undefined,
    size: undefined,
    fileName: undefined,
    fieldKey: "logo",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.ok(result.error);
});

test("validateUpload rejects empty mime string with 400", () => {
  const result = validateUpload({
    mime: "",
    size: 100,
    fileName: "x.jpg",
    fieldKey: "logo",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
});

// --- validateUpload: rejects bad fieldKey with 400 ---
for (const badKey of ["../../etc/passwd", "with space", "with/slash", "dot.in.key", "back\\slash", ""]) {
  test(`validateUpload rejects bad fieldKey ${JSON.stringify(badKey)} with 400`, () => {
    const result = validateUpload({
      mime: "image/jpeg",
      size: 1024,
      fileName: "x.jpg",
      fieldKey: badKey,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.ok(result.error);
  });
}

// --- validateUpload: accepts good fieldKey ---
for (const goodKey of ["asset", "company_logo", "video-intro", "FieldKey42", "a", "A_b-C_1"]) {
  test(`validateUpload accepts good fieldKey ${JSON.stringify(goodKey)}`, () => {
    const result = validateUpload({
      mime: "image/png",
      size: 1024,
      fileName: "x.png",
      fieldKey: goodKey,
    });
    assert.equal(result.ok, true);
    assert.equal(result.ext, "png");
  });
}

// --- validateUpload: defaults extension to "bin" when filename has no extension ---
test("validateUpload uses 'bin' when filename has no extension", () => {
  const result = validateUpload({
    mime: "image/png",
    size: 1024,
    fileName: "noext",
    fieldKey: "asset",
  });
  assert.equal(result.ok, true);
  assert.equal(result.ext, "bin");
});

test("validateUpload uses 'bin' when filename is missing", () => {
  const result = validateUpload({
    mime: "image/png",
    size: 1024,
    fileName: undefined,
    fieldKey: "asset",
  });
  assert.equal(result.ok, true);
  assert.equal(result.ext, "bin");
});

// --- buildFilename: shape + lowercased extension ---
test("buildFilename produces correct shape and lowercases extension", () => {
  const filename = buildFilename({
    fieldKey: "logo",
    ext: "JPG",
    uuid: "11111111-1111-1111-1111-111111111111",
  });
  assert.equal(filename, "logo-11111111-1111-1111-1111-111111111111.jpg");
});

test("buildFilename keeps already-lowercase extension", () => {
  const filename = buildFilename({
    fieldKey: "video_intro",
    ext: "mp4",
    uuid: "abcdefab-cdef-abcd-efab-cdefabcdefab",
  });
  assert.equal(filename, "video_intro-abcdefab-cdef-abcd-efab-cdefabcdefab.mp4");
});

// --- FIELD_KEY_PATTERN sanity ---
test("FIELD_KEY_PATTERN matches alnum/underscore/hyphen only", () => {
  assert.ok(FIELD_KEY_PATTERN.test("a"));
  assert.ok(FIELD_KEY_PATTERN.test("A_b-1"));
  assert.equal(FIELD_KEY_PATTERN.test("a.b"), false);
  assert.equal(FIELD_KEY_PATTERN.test("a/b"), false);
  assert.equal(FIELD_KEY_PATTERN.test(""), false);
});

test("rejects 0-byte file with 400", () => {
  const r = validateUpload({ mime: "image/png", size: 0, fileName: "x.png", fieldKey: "asset" });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.status, 400);
});

test("isSafePathSegment accepts simple ids", () => {
  assert.strictEqual(isSafePathSegment("abc123"), true);
  assert.strictEqual(isSafePathSegment("slide_01_welcome"), true);
  assert.strictEqual(isSafePathSegment("ckxyz-abc"), true);
});

test("isSafePathSegment rejects path traversal attempts", () => {
  for (const bad of ["..", "../etc", "a/b", "a\\b", ".", "", "with space", "a.b"]) {
    assert.strictEqual(isSafePathSegment(bad), false, `should reject: ${bad}`);
  }
});

test("shouldTranscodeUpload returns true only for video", () => {
  assert.strictEqual(shouldTranscodeUpload("video"), true);
  assert.strictEqual(shouldTranscodeUpload("image"), false);
  assert.strictEqual(shouldTranscodeUpload("pptx"), false);
  // Defensive: anything unexpected is "no" so we don't run ffmpeg on a stray category.
  assert.strictEqual(shouldTranscodeUpload("audio"), false);
  assert.strictEqual(shouldTranscodeUpload(undefined), false);
});

// --- pptx_path: force .pptx extension & reject other office formats ---
test("validateUpload forces 'pptx' extension for pptx_path even without extension", () => {
  const result = validateUpload({
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    size: 1024,
    fileName: "deck",
    fieldKey: "pptx_path",
  });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.category, "pptx");
  assert.strictEqual(result.ext, "pptx");
});

test("validateUpload forces 'pptx' extension for pptx_path with .bin", () => {
  const result = validateUpload({
    mime: "application/octet-stream",
    size: 1024,
    fileName: "deck.bin",
    fieldKey: "pptx_path",
  });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.category, "pptx");
  assert.strictEqual(result.ext, "pptx");
});

for (const ext of ["ppt", "doc", "docx", "xls", "xlsx", "pdf", "pps", "ppsx", "key", "pages", "numbers"]) {
  test(`validateUpload rejects pptx_path with .${ext} extension as 400`, () => {
    const result = validateUpload({
      mime: "application/octet-stream",
      size: 1024,
      fileName: `presentation.${ext}`,
      fieldKey: "pptx_path",
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 400);
    assert.strictEqual(result.error, "This is not a .pptx file");
  });
}

