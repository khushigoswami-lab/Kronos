import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROUTE = join(
  __dirname, "..", "..", "src", "app", "api", "chapters", "[chapterId]",
  "slide-content", "[slideId]", "upload", "route.ts",
);
const STATUS_ROUTE = join(
  __dirname, "..", "..", "src", "app", "api", "chapters", "[chapterId]",
  "slide-content", "[slideId]", "upload", "transcodes", "[jobId]", "route.ts",
);
const source = readFileSync(ROUTE, "utf-8");
const statusSource = readFileSync(STATUS_ROUTE, "utf-8");

test("video upload starts a source-bound receipt without waiting for ffmpeg", () => {
  assert.ok(
    /await\s+startSourceBoundTranscode\s*\(/.test(source) &&
      /sourcePath:\s*await\s+realpath\(filePath\)/.test(source),
    "video branch must start a source-bound transcode using a canonical source path",
  );
});

test("authenticated status endpoint rechecks current source bytes and size", () => {
  assert.ok(
    /readFile\(owned\.sourcePath\)/.test(statusSource) &&
      /source_sha256\s*===\s*sha256\(sourceBytes\)/.test(statusSource) &&
      /source_size\s*===\s*sourceStats\.size/.test(statusSource),
    "status endpoint must reject a receipt whose source version changed",
  );
});

test("persisted slide configuration retains the source instead of a private derivative URL", () => {
  const videoBranchStart = source.indexOf("shouldTranscodeUpload(validation.category)");
  assert.ok(videoBranchStart > 0, "video branch must exist");
  const branch = source.slice(videoBranchStart, videoBranchStart + 1400);
  assert.ok(
    /fileUrl:\s*finalFileUrl/.test(source) &&
      /sourceFileUrl:\s*fileUrl/.test(source) &&
      /transcodeReceipt/.test(source) &&
      !/didTranscode\s*=\s*true/.test(branch),
    "video branch must keep the source in PPT-resolvable slide configuration",
  );
});
