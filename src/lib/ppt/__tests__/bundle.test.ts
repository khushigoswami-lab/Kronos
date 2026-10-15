import { describe, test, expect, vi } from "vitest";
import path from "path";
import { mkdir, rm, writeFile } from "fs/promises";
import {
  collectExternalAttachments,
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "../bundle";

// resolveAssetPathsDeep must apply the same prefix-branching as
// resolvePhotoPath / resolveAssetPaths so that MediaPreviewCard uploads
// (which live at /app/uploads/..., NOT /app/public/uploads/...) resolve
// to a path the ppt-service container can actually read.

describe("resolveAssetPathsDeep — prefix branching", () => {
  test("/uploads/<chapterUuid>/... resolves WITHOUT the public/ segment (uploads_data volume)", () => {
    const out = resolveAssetPathsDeep("/uploads/c1/m1/photo-v1.jpg");
    expect(out).toBe(path.join(process.cwd(), "/uploads/c1/m1/photo-v1.jpg"));
    expect(out as string).not.toContain(`${path.sep}public${path.sep}`);
  });

  test("/uploads/members/... keeps the public/ segment (member_photos volume)", () => {
    const out = resolveAssetPathsDeep("/uploads/members/abhishek-mandhania.jpg");
    expect(out).toBe(path.join(process.cwd(), "public", "/uploads/members/abhishek-mandhania.jpg"));
  });

  test("/uploads/profile/... keeps the public/ segment (profile_uploads volume)", () => {
    const out = resolveAssetPathsDeep("/uploads/profile/logo.png");
    expect(out).toBe(path.join(process.cwd(), "public", "/uploads/profile/logo.png"));
  });

  test("/uploads/slide-content/... keeps the public/ segment (slide_content volume)", () => {
    const out = resolveAssetPathsDeep("/uploads/slide-content/banner.jpg");
    expect(out).toBe(path.join(process.cwd(), "public", "/uploads/slide-content/banner.jpg"));
  });

  test("/member-photos/... keeps the public/ segment (legacy alias)", () => {
    const out = resolveAssetPathsDeep("/member-photos/foo.jpg");
    expect(out).toBe(path.join(process.cwd(), "public", "/member-photos/foo.jpg"));
  });

  test("non-asset strings pass through unchanged", () => {
    expect(resolveAssetPathsDeep("https://cdn.example/x.png")).toBe(
      "https://cdn.example/x.png",
    );
    expect(resolveAssetPathsDeep("plain string")).toBe("plain string");
    expect(resolveAssetPathsDeep("")).toBe("");
  });

  test.each([
    "/uploads/../../etc/passwd",
    "/uploads/chapter/../secret.png",
    "/uploads/chapter\\secret.png",
    "/member-photos/../secret.png",
  ])("rejects non-canonical upload path %s", (unsafePath) => {
    expect(() => resolveAssetPathsDeep(unsafePath)).toThrow(
      "Invalid PPT asset path",
    );
  });

  test("recurses into objects and arrays", () => {
    const input = {
      photo: "/uploads/c/m/p.jpg",
      legacy: "/member-photos/x.png",
      keep: "https://cdn/x.png",
      nested: {
        videos: ["/uploads/c/m/v1.mp4", "/uploads/c/m/v2.mp4"],
      },
    };
    const out = resolveAssetPathsDeep(input) as typeof input;
    expect(out.photo).toBe(path.join(process.cwd(), "/uploads/c/m/p.jpg"));
    expect(out.legacy).toBe(path.join(process.cwd(), "public", "/member-photos/x.png"));
    expect(out.keep).toBe("https://cdn/x.png");
    expect(out.nested.videos[0]).toBe(path.join(process.cwd(), "/uploads/c/m/v1.mp4"));
    expect(out.nested.videos[1]).toBe(path.join(process.cwd(), "/uploads/c/m/v2.mp4"));
  });

  test("primitives (number, boolean, null, undefined) pass through", () => {
    expect(resolveAssetPathsDeep(42)).toBe(42);
    expect(resolveAssetPathsDeep(true)).toBe(true);
    expect(resolveAssetPathsDeep(null)).toBe(null);
    expect(resolveAssetPathsDeep(undefined)).toBe(undefined);
  });
});

describe("prepareExternalPptxPayload — canonical upload boundary", () => {
  test("rejects traversal before collecting an external attachment", () => {
    const payload = {
      slides: {
        external: { pptx_path: "/uploads/../../private.pptx" },
      },
    };

    expect(() => prepareExternalPptxPayload(payload)).toThrow(
      "Invalid PPT asset path",
    );
    expect(payload.slides.external).not.toHaveProperty("pptx_rel_target");
  });
});

describe("prepareExternalPptxPayload — deck visibility", () => {
  test("bundles only enabled external_pptx slide attachments", () => {
    const payload = {
      enabled: { slide_enabled: true, slide_disabled: false },
      slides: {
        slide_enabled: { pptx_path: "/uploads/chapter/enabled.pptx" } as {
          pptx_path: string;
          pptx_rel_target?: string;
        },
        slide_disabled: { pptx_path: "/uploads/chapter/disabled.pptx" } as {
          pptx_path: string;
          pptx_rel_target?: string;
        },
      },
    };

    const external = prepareExternalPptxPayload(payload);

    expect(external).toEqual({ slide_enabled: expect.any(String) });
    expect(payload.slides.slide_enabled.pptx_rel_target)
      .toBe("./presentations/slide_enabled.pptx");
    expect(payload.slides.slide_disabled).not.toHaveProperty("pptx_rel_target");
  });

  test("rejects bad presentation extensions before attachment submission", () => {
    const missing: unknown[] = [];
    const payload = {
      slides: {
        slide_bad_ext: {
          pptx_path: "/uploads/chapter/document.pdf",
          pptx_rel_target: "./presentations/stale.pptx",
        },
      },
    };

    expect(() => prepareExternalPptxPayload(payload, { onMissingPresentation: (warning) => missing.push(warning) })).toThrow("External PPT must be a .pptx file");
    expect(payload.slides.slide_bad_ext).not.toHaveProperty("pptx_rel_target");
    expect(missing).toEqual([]);
  });

  test("does not set pptx_rel_target when external_pptx slide has no pptx_path", () => {
    const missing: unknown[] = [];
    const payload = {
      slides: {
        slide_62b_presentation_1: {
          templateKey: "external_pptx",
        },
      },
    };

    const external = prepareExternalPptxPayload(payload, { onMissingPresentation: (warning) => missing.push(warning) });

    expect(external).toEqual({});
    expect(payload.slides.slide_62b_presentation_1).not.toHaveProperty("pptx_rel_target");
    expect(missing).toEqual([{ slideKey: "slide_62b_presentation_1", attachmentKey: "slide_62b_presentation_1", reason: "No presentation uploaded." }]);
  });

  test("reports the owning slide for an empty Power Slot presentation without warning for disabled slides", () => {
    const missing: unknown[] = [];
    const payload = {
      enabled: { weekly: true, disabled: false, present: true },
      slides: {
        weekly: { _cards: [{ __unit: "power_slot", media_type: "PPTX", pptx_rel_target: "./stale.pptx" }] },
        disabled: { templateKey: "external_pptx" },
        present: { pptx_path: "/uploads/chapter/valid.pptx" },
      },
    };
    expect(prepareExternalPptxPayload(payload, { onMissingPresentation: (warning) => missing.push(warning) }))
      .toEqual({ present: expect.any(String) });
    expect(missing).toEqual([{ slideKey: "weekly", attachmentKey: "power-weekly-0", reason: "No presentation uploaded." }]);
    expect(payload.slides.weekly._cards[0]).not.toHaveProperty("pptx_rel_target");
  });
});

describe("prepareExternalPptxPayload — Power Slot attachments", () => {
  test("produces flat server-valid members for Education, Power Slot, and a colliding slide key", async () => {
    const payload: { slides: Record<string, Record<string, unknown>> } = {
      slides: {
        slide_34_education_slot: {
          pptx_path: "/uploads/hotfix-education/education.pptx",
        },
        "power-slide_46_weekly_presentation-0": {
          pptx_path: "/uploads/hotfix-education/adversarial.pptx",
        },
        slide_46_weekly_presentation: {
          _cards: [{
            __unit: "power_slot",
            media_type: "pptx",
            media_path: "/uploads/hotfix-education/power-slot.pptx",
          }],
        },
      },
    };
    const sourcePaths = ["education.pptx", "adversarial.pptx", "power-slot.pptx"]
      .map((filename) => path.join(process.cwd(), "public", "uploads", "hotfix-education", filename));

    try {
      await Promise.all(sourcePaths.map(async (sourcePath) => {
        await mkdir(path.dirname(sourcePath), { recursive: true });
        await writeFile(sourcePath, "pptx");
      }));

      const attachments = await collectExternalAttachments(prepareExternalPptxPayload(payload));
      const members = attachments.map(({ memberName }) => memberName).sort();

      expect(members).toEqual([
        "presentations/power-slide_46_weekly_presentation-0-1.pptx",
        "presentations/power-slide_46_weekly_presentation-0.pptx",
        "presentations/slide_34_education_slot.pptx",
      ]);
      expect(members.every((member) => /^presentations\/[A-Za-z0-9_-]+\.pptx$/.test(member)))
        .toBe(true);
      expect(payload.slides.slide_34_education_slot.pptx_rel_target)
        .toBe("./presentations/slide_34_education_slot.pptx");
      expect(payload.slides.slide_46_weekly_presentation._cards).toEqual([
        expect.objectContaining({
          pptx_rel_target: "./presentations/power-slide_46_weekly_presentation-0-1.pptx",
        }),
      ]);
    } finally {
      await Promise.all(sourcePaths.map((sourcePath) => rm(sourcePath, { force: true })));
    }
  });

  test("assigns each rendered Power Slot card a distinct bundled presentation target", () => {
    const payload: {
      slides: Record<string, { _cards: Array<Record<string, unknown>> }>;
    } = {
      slides: {
        slide_46_weekly_presentation: {
          _cards: [
            {
              __unit: "power_slot",
              media_type: "pptx",
              media_path: "/uploads/chapter-a/power-slot.pptx",
            },
            {
              __unit: "power_slot",
              media_type: "pptx",
              media_path: "/uploads/chapter-b/power-slot.pptx",
            },
          ],
        },
        slide_47_weekly_presentation: {
          _cards: [{
            __unit: "power_slot",
            media_type: "pptx",
            media_path: "/uploads/chapter-c/power-slot.pptx",
          }],
        },
      },
    };

    const external = prepareExternalPptxPayload(payload);

    expect(Object.keys(external)).toEqual([
      "power-slide_46_weekly_presentation-0",
      "power-slide_46_weekly_presentation-1",
      "power-slide_47_weekly_presentation-0",
    ]);
    expect(payload.slides.slide_46_weekly_presentation._cards[0].pptx_rel_target)
      .toBe("./presentations/power-slide_46_weekly_presentation-0.pptx");
    expect(payload.slides.slide_46_weekly_presentation._cards[1].pptx_rel_target)
      .toBe("./presentations/power-slide_46_weekly_presentation-1.pptx");
    expect(payload.slides.slide_47_weekly_presentation._cards[0].pptx_rel_target)
      .toBe("./presentations/power-slide_47_weekly_presentation-0.pptx");
  });

  test("uses the same Power Slot name for the link target and ZIP member", async () => {
    const payload: {
      slides: Record<string, { _cards: Array<Record<string, unknown>> }>;
    } = {
      slides: {
        slide_46_weekly_presentation: {
          _cards: [{
            __unit: "power_slot",
            media_type: "pptx",
            media_path: "/uploads/ignored-by-this-contract.pptx",
          }],
        },
      },
    };
    const sourcePath = path.join(process.cwd(), "public", "uploads", "ignored-by-this-contract.pptx");

    try {
      await mkdir(path.dirname(sourcePath), { recursive: true });
      await writeFile(sourcePath, "pptx");
      const external = prepareExternalPptxPayload(payload);
      const [attachment] = await collectExternalAttachments(external);

      expect(payload.slides.slide_46_weekly_presentation._cards[0].pptx_rel_target)
        .toBe("./presentations/power-slide_46_weekly_presentation-0.pptx");
      expect(attachment.memberName).toBe("presentations/power-slide_46_weekly_presentation-0.pptx");
    } finally {
      await rm(sourcePath, { force: true });
    }
  });

  test("keeps Power Slot attachments separate from an adversarial slide key", () => {
    const payload: {
      slides: Record<string, Record<string, unknown>>;
    } = {
      slides: {
        "power-slide_46_weekly_presentation-0": {
          pptx_path: "/uploads/chapter-a/slide-level.pptx",
        },
        slide_46_weekly_presentation: {
          _cards: [{
            __unit: "power_slot",
            media_type: "pptx",
            media_path: "/uploads/chapter-a/power-slot.pptx",
          }],
        },
      },
    };

    const external = prepareExternalPptxPayload(payload);

    expect(external).toEqual({
      "power-slide_46_weekly_presentation-0": expect.any(String),
      "power-slide_46_weekly_presentation-0-1": expect.any(String),
    });
    expect(payload.slides.slide_46_weekly_presentation._cards).toEqual([
      expect.objectContaining({
        pptx_rel_target: "./presentations/power-slide_46_weekly_presentation-0-1.pptx",
      }),
    ]);
  });

  test("rejects slash-containing slide keys before submitting an external bundle", async () => {
    const payload: {
      slides: Record<string, Record<string, unknown>>;
    } = {
      slides: {
        "power/foo-0": {
          pptx_path: "/uploads/chapter-a/slide-level.pptx",
        },
        foo: {
          _cards: [{
            __unit: "power_slot",
            media_type: "pptx",
            media_path: "/uploads/chapter-a/power-slot.pptx",
          }],
        },
      },
    };

    const external = prepareExternalPptxPayload(payload);

    await expect(collectExternalAttachments(external)).rejects.toThrow(
      "Unsafe external PPT slide key",
    );
    expect(payload.slides["power/foo-0"].pptx_rel_target)
      .toBe("./presentations/power/foo-0.pptx");
    expect(payload.slides.foo._cards).toEqual([
      expect.objectContaining({
        pptx_rel_target: "./presentations/power-foo-0.pptx",
      }),
    ]);
  });
});

// Production meeting_data.json was poisoned by an earlier buggy resolver
// (commit e3579e33) writing absolute filesystem paths back into config:
//   /app/uploads/members/foo.jpg
//   /app/public/uploads/profile/logo.png
//   /app/public/uploads/slide-content/banner.jpg
// The resolver must self-correct these inputs by stripping the /app
// (or /app/public) prefix and resolving the rest under public/.
describe("resolveAssetPathsDeep — poisoned /app prefix self-correct", () => {
  for (const sub of ["members", "profile", "slide-content"]) {
    test(`/app/uploads/${sub}/... → public/uploads/${sub}/...`, () => {
      const out = resolveAssetPathsDeep(`/app/uploads/${sub}/foo.jpg`);
      expect(out).toBe(
        path.join(process.cwd(), "public", `/uploads/${sub}/foo.jpg`),
      );
    });

    test(`/app/public/uploads/${sub}/... → public/uploads/${sub}/...`, () => {
      const out = resolveAssetPathsDeep(`/app/public/uploads/${sub}/foo.jpg`);
      expect(out).toBe(
        path.join(process.cwd(), "public", `/uploads/${sub}/foo.jpg`),
      );
    });
  }

  test("non-public-volume /uploads/<chapter>/... is unaffected", () => {
    const out = resolveAssetPathsDeep("/uploads/c1/m1/photo.jpg");
    expect(out).toBe(path.join(process.cwd(), "/uploads/c1/m1/photo.jpg"));
    expect(out as string).not.toContain(`${path.sep}public${path.sep}`);
  });

  test("/app/uploads/<chapter>/... (not a legacy subfolder) does NOT match poisoned form", () => {
    // /app/uploads/<uuid>/... is not a legacy public-volume path; conservatively
    // leave it alone (would have come from the uploads_data volume which is
    // already mounted at /app/uploads). The string passes through untouched
    // because the poisoned regex only matches the three legacy subfolders.
    const out = resolveAssetPathsDeep("/app/uploads/c1/m1/photo.jpg");
    expect(out).toBe("/app/uploads/c1/m1/photo.jpg");
  });
});
