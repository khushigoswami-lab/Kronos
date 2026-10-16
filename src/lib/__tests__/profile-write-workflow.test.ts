// P04/P12/P17: a delayed autosave must not recreate or overwrite a sealed
// draft after submission. These tests model the transactional service seam;
// the disposable-Postgres suite separately covers the database guard.
import { describe, expect, it, vi } from "vitest";
import {
  buildPreservationEnvelope,
  saveProfileDraftRevision,
  submitProfileRevision,
  type ProfileDraftWriteInput,
} from "@/lib/profile-preservation";

const CHAPTER_ID = "chapter-protected";
const MEMBER_ID = "member-protected";

function transactionWithDraft(draft: Record<string, unknown> | null) {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    profileSnapshot: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "snapshot-1" }),
    },
    profileDraft: {
      findUnique: vi.fn().mockResolvedValue(draft),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
}

function input(overrides: Partial<ProfileDraftWriteInput> = {}): ProfileDraftWriteInput {
  return {
    chapterId: CHAPTER_ID,
    memberId: MEMBER_ID,
    draftData: { displayFirstName: "Delayed" },
    requestId: "autosave-request-1",
    ...overrides,
  };
}

describe("saveProfileDraftRevision", () => {
  it("returns recoverable 409 and never writes when the retained head is sealed", async () => {
    const tx = transactionWithDraft({
      id: "sealed-draft",
      memberId: MEMBER_ID,
      draftData: { displayFirstName: "Submitted" },
      revision: 4,
      state: "SUBMITTED",
    });

    const result = await saveProfileDraftRevision(tx as never, input({ draftId: "sealed-draft", expectedRevision: 4 }));

    expect(result).toEqual({
      ok: false,
      status: 409,
      currentRevision: 4,
      recoverable: true,
    });
    expect(tx.profileDraft.update).not.toHaveBeenCalled();
    expect(tx.profileDraft.create).not.toHaveBeenCalled();
    expect(tx.profileSnapshot.create).not.toHaveBeenCalled();
  });

  it("advances the same legacy unique head only after explicit start-new-draft", async () => {
    const sealed = {
      id: "sealed-draft",
      memberId: MEMBER_ID,
      draftData: { displayFirstName: "Submitted" },
      revision: 4,
      state: "DISCARDED",
    };
    const tx = transactionWithDraft(sealed);
    vi.mocked(tx.profileDraft.update).mockResolvedValue({
      id: "sealed-draft",
      memberId: MEMBER_ID,
      revision: 5,
      state: "EDITING",
    });

    const result = await saveProfileDraftRevision(
      tx as never,
      input({ startNewDraft: true, draftId: "sealed-draft", expectedRevision: 4, requestId: "autosave-request-2" }),
    );

    expect(result).toMatchObject({ ok: true, entityId: "sealed-draft", revision: 5, replayed: false });
    expect(tx.profileDraft.create).not.toHaveBeenCalled();
    expect(tx.profileDraft.update).toHaveBeenCalledWith({
      where: { id: "sealed-draft" },
      data: expect.objectContaining({ state: "EDITING", revision: 5 }),
      select: expect.any(Object),
    });
    expect(tx.profileSnapshot.create).toHaveBeenCalledTimes(2);
    expect(tx.profileSnapshot.create).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: expect.objectContaining({ source: "preservation_v1:draft.new" }),
    }));
  });

  it("seals the submitted draft and archives both heads in the same write transaction", async () => {
    const editing = { id: "editing-draft", memberId: MEMBER_ID, draftData: { name: "Sasha" }, revision: 2, state: "EDITING" };
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      profileSnapshot: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "snapshot" }) },
      profileDraft: {
        findUnique: vi.fn().mockResolvedValue(editing),
        update: vi.fn().mockResolvedValue({ id: "editing-draft", revision: 3 }),
      },
      memberProfile: { findUnique: vi.fn().mockResolvedValue({ id: "profile-1" }), create: vi.fn() },
      profileSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "submission-1", revision: 1 }),
        update: vi.fn(),
      },
    };

    const result = await submitProfileRevision(tx as never, {
      chapterId: CHAPTER_ID, memberId: MEMBER_ID, profileData: { presentingCategory: "Software" },
      requestId: "submit-request-1", draftId: "editing-draft", expectedDraftRevision: 2,
    });

    expect(result).toMatchObject({ ok: true, created: true, submission: { id: "submission-1", revision: 1 } });
    expect(tx.profileDraft.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "editing-draft" }, data: expect.objectContaining({ state: "SUBMITTED", revision: 3 }),
    }));
    expect(tx.profileSnapshot.create).toHaveBeenCalledTimes(2);
    expect(tx.profileSnapshot.create).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: expect.objectContaining({ source: "preservation_v1:submission.submit" }),
    }));
  });

  it("creates a missing profile from canonical member names without applying unapproved submission names", async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      profileSnapshot: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "snapshot" }) },
      profileDraft: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
      member: {
        findUnique: vi.fn().mockResolvedValue({ firstName: "Stored", lastName: "Member" }),
      },
      memberProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "profile-created" }),
      },
      profileSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "submission-created", revision: 1 }),
        update: vi.fn(),
      },
    };

    await submitProfileRevision(tx as never, {
      chapterId: CHAPTER_ID,
      memberId: MEMBER_ID,
      requestId: "submit-first-profile-1",
      profileData: {
        displayFirstName: "Unapproved",
        displayLastName: "Submission",
        presentingCategory: "Software",
      },
    });

    expect(tx.memberProfile.create).toHaveBeenCalledWith({
      data: {
        memberId: MEMBER_ID,
        displayFirstName: "Stored",
        displayLastName: "Member",
      },
      select: { id: true },
    });
  });

  it("creates a missing profile from canonical member names when submission data omits display names", async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      profileSnapshot: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "snapshot" }) },
      profileDraft: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() },
      member: {
        findUnique: vi.fn().mockResolvedValue({ firstName: "Stored", lastName: "Member" }),
      },
      memberProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "profile-created" }),
      },
      profileSubmission: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "submission-created", revision: 1 }),
        update: vi.fn(),
      },
    };

    await submitProfileRevision(tx as never, {
      chapterId: CHAPTER_ID,
      memberId: MEMBER_ID,
      requestId: "submit-first-profile-without-display-names",
      profileData: { presentingCategory: "Software" },
    });

    expect(tx.memberProfile.create).toHaveBeenCalledWith({
      data: {
        memberId: MEMBER_ID,
        displayFirstName: "Stored",
        displayLastName: "Member",
      },
      select: { id: true },
    });
    expect(tx.profileSubmission.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ submittedData: { presentingCategory: "Software" } }),
    }));
  });

  it("replays only the same payload for a request ID and rejects conflicting reuse", async () => {
    const replayEnvelope = buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: "draft-1",
      revision: 3,
      requestId: "autosave-request-1",
      payload: { state: "EDITING", draftData: { displayFirstName: "Delayed" } },
      mediaRefs: [],
    });
    const tx = transactionWithDraft(null);
    vi.mocked(tx.profileSnapshot.findFirst).mockResolvedValue({
      source: "preservation_v1:draft.autosave", snapshotJson: replayEnvelope,
    });

    expect(await saveProfileDraftRevision(tx as never, input())).toMatchObject({
      ok: true, entityId: "draft-1", revision: 3, replayed: true,
    });
    expect(await saveProfileDraftRevision(tx as never, input({ draftData: { displayFirstName: "Different" } }))).toEqual({
      ok: false, status: 409, currentRevision: 3, recoverable: true,
    });
    expect(tx.profileDraft.update).not.toHaveBeenCalled();
  });
});
