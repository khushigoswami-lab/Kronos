// Regression test for N4 (Round 5): upload-field help text strings must be
// derived from the slide-content-upload.mjs cap constants, not hardcoded.
//
// History: M10 bumped VIDEO_MAX_BYTES from 600 MB to 1 GB but the user-facing
// help text in VideoUploadField + SponsorVideosField still read "600 MB",
// confusing users who wondered if their 700 MB upload would succeed (it does).
// This test pins the wiring so a future cap bump doesn't desync the UI again.
//
// Strategy: render each field with a stub onChange and assert the help text
// node contains the cap LABEL produced by formatUploadCap (the same helper
// the field uses), not a stale literal. Renders avoid grepping source files
// — they verify the actual user-visible string.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { ImageUploadField } from "../ImageUploadField";
import { VideoUploadField } from "../VideoUploadField";
import { PptxUploadField } from "../PptxUploadField";
import { SponsorVideosField } from "../SponsorVideosField";
import { formatUploadCap } from "../formatUploadCap";
import {
  IMAGE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  PPTX_MAX_BYTES,
  COMPRESS_WARN_THRESHOLD_BYTES,
} from "@/lib/uploads/slide-content-upload";

const VIDEO_LABEL = formatUploadCap(VIDEO_MAX_BYTES); // "1 GB"
const IMAGE_LABEL = formatUploadCap(IMAGE_MAX_BYTES); // "50 MB"
const PPTX_LABEL = formatUploadCap(PPTX_MAX_BYTES); // "500 MB"
const THRESHOLD_LABEL = formatUploadCap(COMPRESS_WARN_THRESHOLD_BYTES); // "100 MB"

const baseField = (key: string, label: string) => ({
  key,
  label,
  type: "image" as const,
  default: "",
});

function withQueryClient(node: ReactElement): ReactElement {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{node}</QueryClientProvider>;
}

beforeEach(() => {
  // SponsorVideosField fetches sponsors via react-query; stub fetch so the
  // empty state renders fast (we only care about the help-text footer here).
  (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () =>
    new Response(JSON.stringify({ data: { roleId: null, roleName: null, members: [] } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  ) as typeof fetch;
});

describe("upload field help text reflects cap constants", () => {
  it("VideoUploadField help text contains the VIDEO_MAX_BYTES label and not '600 MB'", () => {
    render(
      <VideoUploadField
        field={baseField("video", "Video")}
        value=""
        onChange={() => {}}
        chapterId="c1"
        slideId="s1"
      />
    );
    const help = screen.getByText(/MP4, WebM, MOV/i);
    expect(help.textContent).toContain(VIDEO_LABEL);
    expect(help.textContent).toContain(THRESHOLD_LABEL);
    expect(help.textContent).not.toMatch(/600\s?MB/i);
  });

  it("SponsorVideosField footer text contains the VIDEO_MAX_BYTES label and not '600 MB'", () => {
    render(
      withQueryClient(
        <SponsorVideosField
          field={baseField("sponsor_videos", "Sponsor Videos")}
          value={{}}
          onChange={() => {}}
          chapterId="c1"
          slideId="s1"
        />
      )
    );
    const help = screen.getByText(/One video per sponsor/i);
    expect(help.textContent).toContain(VIDEO_LABEL);
    expect(help.textContent).toContain(THRESHOLD_LABEL);
    expect(help.textContent).not.toMatch(/600\s?MB/i);
  });

  it("ImageUploadField help text contains the IMAGE_MAX_BYTES label and not '10 MB'", () => {
    render(
      <ImageUploadField
        field={baseField("image", "Image")}
        value=""
        onChange={() => {}}
        chapterId="c1"
        slideId="s1"
      />
    );
    const help = screen.getByText(/JPG, PNG/i);
    expect(help.textContent).toContain(IMAGE_LABEL);
    // Specifically: don't accept "10 MB" alone (would be the legacy stale value).
    expect(help.textContent).not.toMatch(/Up to 10 MB/i);
  });

  it("PptxUploadField help text contains the PPTX_MAX_BYTES label", () => {
    render(
      <PptxUploadField
        field={baseField("pptx", "Presentation")}
        value=""
        onChange={() => {}}
        chapterId="c1"
        slideId="s1"
      />
    );
    const help = screen.getByText(/PowerPoint \.pptx only/i);
    expect(help.textContent).toContain(PPTX_LABEL);
    expect(help.textContent).toContain(THRESHOLD_LABEL);
  });
});
