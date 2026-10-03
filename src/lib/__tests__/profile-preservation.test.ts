// P02/P09/P17: an archive must be deterministic, readable alongside the old
// raw ProfileSnapshot shape, and derive weekly media only from approved data.
import { describe, expect, it } from "vitest";
import {
  appendProfileRevision,
  buildPreservationEnvelope,
  readProfileSnapshot,
} from "@/lib/profile-preservation";
import { normalizeApprovedWeeklyMedia } from "@/lib/ppt/approved-weekly-media";

describe("profile preservation envelopes", () => {
  it("canonicalizes object keys without changing array order or stored values", () => {
    const envelope = buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: "draft-1",
      revision: 3,
      requestId: "request-1",
      payload: {
        z: "last",
        nested: { b: 2, a: 1 },
        list: [{ z: 3, a: 1 }, "left"],
      },
    });

    expect(envelope.canonicalJsonSha256).toBe(
      "92c99b002a224c8fd5fac7d4194cd3a34713fbe8e71ec16bc0a0d290a62e46f0",
    );
    expect(envelope.payload).toEqual({
      z: "last",
      nested: { b: 2, a: 1 },
      list: [{ z: 3, a: 1 }, "left"],
    });
  });

  it("writes a versioned preservation envelope without changing the raw legacy snapshot reader", async () => {
    const create = async ({ data }: { data: Record<string, unknown> }) => ({
      id: "snapshot-1",
      ...data,
    });
    const tx = { profileSnapshot: { create } };
    const envelope = buildPreservationEnvelope({
      entityKind: "SUBMISSION",
      entityId: "submission-1",
      revision: 2,
      requestId: "request-2",
      payload: { productServiceVideo: "/uploads/video-v2.mp4" },
    });

    const result = await appendProfileRevision(tx as never, {
      chapterId: "chapter-1",
      memberId: "member-1",
      sourceEvent: "pending_supersede",
      envelope,
    });

    expect(result.snapshotId).toBe("snapshot-1");
    expect(
      readProfileSnapshot({
        source: "pre_approval",
        snapshotJson: { displayFirstName: "Existing Profile" },
      }),
    ).toEqual({ kind: "legacy", payload: { displayFirstName: "Existing Profile" } });
    expect(
      readProfileSnapshot({
        source: "preservation_v1:pending_supersede",
        snapshotJson: envelope,
      }),
    ).toEqual({ kind: "preservation", envelope });
  });
});

describe("approved weekly media", () => {
  it("returns a video only when the approved profile has a video", () => {
    expect(
      normalizeApprovedWeeklyMedia({
        productServiceVideo: "/uploads/video-v4.mp4",
        productPhotos: [],
      }),
    ).toEqual({ mode: "VIDEO", photos: [], video: "/uploads/video-v4.mp4" });
  });

  it("returns approved photos without a pending or historic media fallback", () => {
    expect(
      normalizeApprovedWeeklyMedia({
        productServiceVideo: null,
        productPhotos: ["/uploads/products/2-v1.jpg", "/uploads/products/2-v2.jpg"],
      }),
    ).toEqual({
      mode: "PHOTOS",
      photos: ["/uploads/products/2-v1.jpg", "/uploads/products/2-v2.jpg"],
      video: null,
    });
  });
});
