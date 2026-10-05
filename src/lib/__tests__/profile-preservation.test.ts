// P02/P09/P17: an archive must be deterministic, readable alongside the old
// raw ProfileSnapshot shape, and derive weekly media only from approved data.
import { describe, expect, it, vi } from "vitest";
import {
  appendProfileRevision,
  buildPreservationEnvelope,
  readProfileSnapshot,
  saveProfileDraftRevision,
  submitProfileRevision,
} from "@/lib/profile-preservation";
import { normalizeApprovedWeeklyMedia } from "@/lib/ppt/approved-weekly-media";

function draftReplayTx(snapshot: { source: string; snapshotJson: unknown } | null) {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    profileSnapshot: {
      findFirst: vi.fn().mockResolvedValue(snapshot),
      create: vi.fn().mockResolvedValue({ id: "snapshot-write" }),
    },
    profileDraft: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "draft-write", revision: 1 }),
      update: vi.fn(),
    },
  };
}

function submissionReplayTx(snapshot: { source: string; snapshotJson: unknown } | null) {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    profileSnapshot: {
      findFirst: vi.fn().mockResolvedValue(snapshot),
      create: vi.fn().mockResolvedValue({ id: "snapshot-write" }),
    },
    profileDraft: { findUnique: vi.fn() },
    memberProfile: { findUnique: vi.fn(), create: vi.fn() },
    profileSubmission: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
}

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

  it("replays a self-consistent autosave envelope without writing another draft or snapshot", async () => {
    const envelope = buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: "draft-1",
      revision: 3,
      requestId: "draft-replay-request",
      payload: { state: "EDITING", draftData: { company: "Acme" } },
    });
    const tx = draftReplayTx({ source: "preservation_v1:draft.autosave", snapshotJson: envelope });

    await expect(saveProfileDraftRevision(tx as never, {
      chapterId: "chapter-1",
      memberId: "member-1",
      draftData: { company: "Acme" },
      requestId: "draft-replay-request",
    })).resolves.toEqual({ ok: true, entityId: "draft-1", revision: 3, replayed: true });

    expect(tx.profileDraft.findUnique).not.toHaveBeenCalled();
    expect(tx.profileSnapshot.create).not.toHaveBeenCalled();
  });

  it("refuses a draft replay with a tampered envelope digest before any write", async () => {
    const envelope = buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: "draft-1",
      revision: 3,
      requestId: "draft-tampered-request",
      payload: { state: "EDITING", draftData: { company: "Acme" } },
    });
    const tx = draftReplayTx({
      source: "preservation_v1:draft.autosave",
      snapshotJson: { ...envelope, canonicalJsonSha256: "0".repeat(64) },
    });

    await expect(saveProfileDraftRevision(tx as never, {
      chapterId: "chapter-1",
      memberId: "member-1",
      draftData: { company: "Acme" },
      requestId: "draft-tampered-request",
    })).rejects.toThrow(/integrity/i);

    expect(tx.profileDraft.findUnique).not.toHaveBeenCalled();
    expect(tx.profileSnapshot.create).not.toHaveBeenCalled();
  });

  it("refuses a submission replay with a tampered envelope digest before any write", async () => {
    const envelope = buildPreservationEnvelope({
      entityKind: "SUBMISSION",
      entityId: "submission-1",
      revision: 3,
      requestId: "submission-tampered-request",
      payload: { company: "Acme" },
    });
    const tx = submissionReplayTx({
      source: "preservation_v1:submission.submit",
      snapshotJson: { ...envelope, canonicalJsonSha256: "0".repeat(64) },
    });

    await expect(submitProfileRevision(tx as never, {
      chapterId: "chapter-1",
      memberId: "member-1",
      profileData: { company: "Acme" },
      requestId: "submission-tampered-request",
    })).rejects.toThrow(/integrity/i);

    expect(tx.profileDraft.findUnique).not.toHaveBeenCalled();
    expect(tx.memberProfile.findUnique).not.toHaveBeenCalled();
    expect(tx.profileSubmission.findFirst).not.toHaveBeenCalled();
    expect(tx.profileSnapshot.create).not.toHaveBeenCalled();
  });

  it("does not treat missing or malformed snapshots as idempotent replays", async () => {
    for (const snapshot of [
      null,
      { source: "preservation_v1:draft.autosave", snapshotJson: { requestId: "missing-envelope-fields" } },
    ]) {
      const tx = draftReplayTx(snapshot);
      await expect(saveProfileDraftRevision(tx as never, {
        chapterId: "chapter-1",
        memberId: "member-1",
        draftData: { company: "Acme" },
        requestId: "missing-envelope-fields",
      })).resolves.toEqual({ ok: true, entityId: "draft-write", revision: 1, replayed: false });
      expect(tx.profileDraft.create).toHaveBeenCalledOnce();
    }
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

  it("plays the video when photos are also approved (video wins, photos dropped)", () => {
    expect(
      normalizeApprovedWeeklyMedia({
        productServiceVideo: "/uploads/video-v4.mp4",
        productPhotos: ["/uploads/products/2-v1.jpg", "/uploads/products/2-v2.jpg"],
      }),
    ).toEqual({ mode: "VIDEO", photos: [], video: "/uploads/video-v4.mp4" });
  });

  it("returns no media when neither a video nor a usable photo is approved", () => {
    expect(
      normalizeApprovedWeeklyMedia({ productServiceVideo: "  ", productPhotos: ["", "  ", 7] }),
    ).toEqual({ mode: "NONE", photos: [], video: null });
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
