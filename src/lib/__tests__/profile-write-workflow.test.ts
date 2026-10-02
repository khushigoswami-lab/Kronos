// P04/P12/P17: a delayed autosave must not recreate or overwrite a sealed
// draft after submission. These tests model the transactional service seam;
// the disposable-Postgres suite separately covers the database guard.
import { describe, expect, it, vi } from "vitest";
import {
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
      findFirst: vi.fn()
        .mockResolvedValueOnce(draft)
        .mockResolvedValueOnce(draft),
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

  it("creates a distinct editable draft only after an explicit start-new-draft request", async () => {
    const sealed = {
      id: "sealed-draft",
      memberId: MEMBER_ID,
      draftData: { displayFirstName: "Submitted" },
      revision: 4,
      state: "DISCARDED",
    };
    const tx = transactionWithDraft(sealed);
    vi.mocked(tx.profileDraft.create).mockResolvedValue({
      id: "new-draft",
      memberId: MEMBER_ID,
      revision: 1,
      state: "EDITING",
    });

    const result = await saveProfileDraftRevision(
      tx as never,
      input({ startNewDraft: true, requestId: "autosave-request-2" }),
    );

    expect(result).toMatchObject({ ok: true, entityId: "new-draft", revision: 1, replayed: false });
    expect(tx.profileDraft.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ memberId: MEMBER_ID, state: "EDITING", revision: 1 }),
      select: expect.any(Object),
    });
    expect(tx.profileSnapshot.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ source: "preservation_v1:draft.autosave" }),
    }));
  });

  it("seals the submitted draft and archives both heads in the same write transaction", async () => {
    const editing = { id: "editing-draft", memberId: MEMBER_ID, draftData: { name: "Sasha" }, revision: 2, state: "EDITING" };
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      profileSnapshot: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "snapshot" }) },
      profileDraft: {
        findFirst: vi.fn().mockResolvedValue(editing),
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
});
