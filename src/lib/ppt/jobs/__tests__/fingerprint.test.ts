import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { collectExternalAttachments } from "../../bundle";
import {
  canonicalJson,
  createPptJobFingerprint,
} from "../fingerprint";
import type { PptExternalAttachment } from "../types";

function attachment(
  overrides: Partial<PptExternalAttachment> = {},
): PptExternalAttachment {
  return {
    memberName: "presentations/slide-a.pptx",
    sourcePath: "/uploads/slide-a.pptx",
    size: 100,
    mtimeNs: "1000",
    ...overrides,
  };
}

function fingerprint(attachments: PptExternalAttachment[]) {
  return createPptJobFingerprint({
    chapterId: "chapter-1",
    payload: { slides: {}, enabled: {} },
    attachments,
    rendererVersion: "build-1",
  });
}

describe("createPptJobFingerprint", () => {
  it("includes the renderer version while retaining stable hashes for the same version", () => {
    const base = {
      chapterId: "chapter-1",
      payload: { enabled: { opening: true } },
      attachments: [attachment()],
      rendererVersion: "build-1",
    };

    expect(createPptJobFingerprint(base)).toBe(createPptJobFingerprint({ ...base }));
    expect(createPptJobFingerprint(base)).not.toBe(
      createPptJobFingerprint({ ...base, rendererVersion: "build-2" }),
    );
  });

  it("produces one fingerprint for recursively equivalent object order", () => {
    const left = createPptJobFingerprint({
      chapterId: "chapter-1",
      payload: {
        enabled: { b: true, a: false },
        slides: { x: { z: 1, y: 2 } },
      },
      attachments: [],
      rendererVersion: "build-1",
    });
    const right = createPptJobFingerprint({
      chapterId: "chapter-1",
      payload: {
        slides: { x: { y: 2, z: 1 } },
        enabled: { a: false, b: true },
      },
      attachments: [],
      rendererVersion: "build-1",
    });

    expect(left).toBe(right);
    expect(left).toMatch(/^[0-9a-f]{64}$/);
  });

  it("preserves array order in the fingerprint", () => {
    const left = createPptJobFingerprint({
      chapterId: "chapter-1",
      payload: { order: ["opening", "weekly"] },
      attachments: [],
      rendererVersion: "build-1",
    });
    const right = createPptJobFingerprint({
      chapterId: "chapter-1",
      payload: { order: ["weekly", "opening"] },
      attachments: [],
      rendererVersion: "build-1",
    });

    expect(left).not.toBe(right);
  });

  it("sorts attachment identity before hashing", () => {
    const slideA = attachment();
    const slideB = attachment({
      memberName: "presentations/slide-b.pptx",
      sourcePath: "/uploads/slide-b.pptx",
    });

    expect(fingerprint([slideA, slideB])).toBe(fingerprint([slideB, slideA]));
  });

  it("changes when attachment size or mtimeNs changes", () => {
    const base = attachment({ size: 100, mtimeNs: "1000" });

    expect(fingerprint([base])).not.toBe(
      fingerprint([attachment({ size: 101, mtimeNs: "1000" })]),
    );
    expect(fingerprint([base])).not.toBe(
      fingerprint([attachment({ size: 100, mtimeNs: "1001" })]),
    );
  });

  it("includes contract version, chapter, payload, and attachment path identity", () => {
    const base = {
      chapterId: "chapter-1",
      payload: { enabled: { opening: true } },
      attachments: [attachment()],
      rendererVersion: "build-1",
    };

    expect(createPptJobFingerprint(base)).not.toBe(
      createPptJobFingerprint({ ...base, contractVersion: 2 }),
    );
    expect(createPptJobFingerprint(base)).not.toBe(
      createPptJobFingerprint({ ...base, chapterId: "chapter-2" }),
    );
    expect(createPptJobFingerprint(base)).not.toBe(
      createPptJobFingerprint({
        ...base,
        payload: { enabled: { opening: false } },
      }),
    );
    expect(createPptJobFingerprint(base)).not.toBe(
      createPptJobFingerprint({
        ...base,
        attachments: [attachment({ sourcePath: "/other/slide-a.pptx" })],
      }),
    );
  });
});

describe("canonicalJson", () => {
  it.each([
    ["undefined", undefined],
    ["function", () => undefined],
    ["symbol", Symbol("unsupported")],
    ["bigint", BigInt(1)],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["non-plain object", new Date("2026-08-26T00:00:00Z")],
  ])("rejects %s values instead of silently changing the payload", (_name, value) => {
    expect(() => canonicalJson({ value })).toThrow(TypeError);
  });

  it("rejects sparse array entries as unsupported undefined values", () => {
    expect(() => canonicalJson(Array(1))).toThrow(
      "Unsupported PPT payload value: undefined",
    );
  });

  it("rejects cycles with a deterministic error", () => {
    const payload: Record<string, unknown> = {};
    payload.self = payload;

    expect(() => canonicalJson(payload)).toThrow("Cyclic PPT payload");
  });

  it("allows the same plain object to appear in separate non-cyclic branches", () => {
    const shared = { title: "Weekly Presentation" };

    expect(canonicalJson({ first: shared, second: shared })).toBe(
      '{"first":{"title":"Weekly Presentation"},"second":{"title":"Weekly Presentation"}}',
    );
  });
});

describe("collectExternalAttachments", () => {
  let tempRoot: string;
  let slideAPath: string;
  let slideBPath: string;
  let textPath: string;
  let directoryPath: string;

  beforeAll(async () => {
    tempRoot = await mkdtemp(path.join(tmpdir(), "ppt-attachments-"));
    slideAPath = path.join(tempRoot, "slide-a.pptx");
    slideBPath = path.join(tempRoot, "slide-b.pptx");
    textPath = path.join(tempRoot, "slide-a.txt");
    directoryPath = path.join(tempRoot, "directory.pptx");
    await Promise.all([
      writeFile(slideAPath, "a".repeat(10)),
      writeFile(slideBPath, "b".repeat(20)),
      writeFile(textPath, "not a presentation"),
      mkdir(directoryPath),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      unlink(slideAPath),
      unlink(slideBPath),
      unlink(textPath),
      rmdir(directoryPath),
    ]);
    await rmdir(tempRoot);
  });

  it("returns validated file metadata in slide-key order", async () => {
    const [slideAInfo, slideBInfo] = await Promise.all([
      stat(slideAPath, { bigint: true }),
      stat(slideBPath, { bigint: true }),
    ]);

    await expect(collectExternalAttachments({
      slide_Yg: slideBPath,
      slide_YQ: slideAPath,
    })).resolves.toEqual([
      {
        memberName: "presentations/slide_YQ.pptx",
        sourcePath: slideAPath,
        size: 10,
        mtimeNs: slideAInfo.mtimeNs.toString(),
      },
      {
        memberName: "presentations/slide_Yg.pptx",
        sourcePath: slideBPath,
        size: 20,
        mtimeNs: slideBInfo.mtimeNs.toString(),
      },
    ]);
  });

  it("rejects an unsafe slide key before reading its source", async () => {
    await expect(
      collectExternalAttachments({ "../escape": "/uploads/escape.pptx" }),
    ).rejects.toThrow("Unsafe external PPT slide key: ../escape");
  });

  it("rejects a source whose filename is not a pptx", async () => {
    await expect(
      collectExternalAttachments({ slide_YQ: textPath }),
    ).rejects.toThrow("External PPT must be a .pptx file: slide_YQ");
  });

  it("rejects a non-regular source", async () => {
    await expect(
      collectExternalAttachments({ slide_YQ: directoryPath }),
    ).rejects.toThrow("External PPT is not a file: slide_YQ");
  });
});
