// Regression test for N4 (Round 5): the runtime caps in src/lib/upload.ts
// (used by the public-token /api/public/[token]/upload pipeline) must stay in
// lockstep with the slide-content-upload.mjs constants.
//
// History: M10 bumped VIDEO_MAX_BYTES to 1 GB in slide-content-upload.mjs
// but src/lib/upload.ts still capped video at 600 MB, creating a confusing
// split where slide-manager accepted 1 GB but the public /upload route
// rejected 700 MB videos. This test pins the linkage so a future cap bump
// touches both constants atomically.

import { describe, it, expect } from "vitest";
import { MAX_SIZES } from "@/lib/upload";
import {
  IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  PPTX_MAX_BYTES,
} from "@/lib/uploads/slide-content-upload";

describe("src/lib/upload.ts MAX_SIZES match slide-content-upload.mjs", () => {
  it("video cap matches VIDEO_MAX_BYTES (1 GB)", () => {
    expect(MAX_SIZES.video).toBe(VIDEO_MAX_BYTES);
  });

  // image vs photo/logo/product divergence:
  //   slide-content treats all bitmaps as a single "image" category (50 MB).
  //   upload.ts has historically split into photo (5 MB) / logo (5 MB) /
  //   product (10 MB) for profile uploads, where the smaller cap is a
  //   deliberate UX guardrail (member photos shouldn't be 50 MB raws).
  //   We do NOT enforce equality for those — they're allowed to be smaller.
  it("photo/logo/product caps are <= IMAGE_MAX_BYTES (smaller is fine, larger is a bug)", () => {
    expect(MAX_SIZES.photo).toBeLessThanOrEqual(IMAGE_MAX_BYTES);
    expect(MAX_SIZES.logo).toBeLessThanOrEqual(IMAGE_MAX_BYTES);
    expect(MAX_SIZES.product).toBeLessThanOrEqual(IMAGE_MAX_BYTES);
  });

  // PPTX_MAX_BYTES exists in slide-content-upload.mjs but upload.ts has no
  // pptx category — referenced here only to keep this test file as the
  // single source of truth for cap-alignment knowledge so a reader can see
  // what's in scope.
  it("PPTX_MAX_BYTES is referenced (sanity check that the import resolves)", () => {
    expect(PPTX_MAX_BYTES).toBeGreaterThan(0);
  });
});
