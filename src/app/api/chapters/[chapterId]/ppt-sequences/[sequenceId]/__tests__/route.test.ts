import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findSequence: vi.fn(),
  updateSequence: vi.fn(),
  deleteSequence: vi.fn(),
  findSlides: vi.fn(),
  updateManySequences: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    pptSequence: {
      findFirst: mocks.findSequence,
      update: mocks.updateSequence,
      delete: mocks.deleteSequence,
      updateMany: mocks.updateManySequences,
    },
    slideDefinition: { findMany: mocks.findSlides },
    $transaction: mocks.transaction,
  },
}));

import { DELETE, PATCH } from "../route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sequenceId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const params = { params: Promise.resolve({ chapterId, sequenceId }) };

describe("PPT sequence item live authority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "old-super-admin", role: "SUPER_ADMIN" } });
    mocks.authorize.mockResolvedValue({
      ok: true,
      chapterId,
      actor: { userId: "live-editor", chapterId, capabilities: ["ppt.edit"] },
    });
    mocks.findSequence.mockResolvedValue({ id: sequenceId, chapterId });
    mocks.transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({
      pptSequence: { updateMany: mocks.updateManySequences, update: mocks.updateSequence },
    }));
  });

  it("denies a revoked super-admin before looking up or deleting a sequence", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await DELETE(new NextRequest("http://localhost/private"), params);

    expect(response.status).toBe(403);
    expect(mocks.findSequence).not.toHaveBeenCalled();
    expect(mocks.deleteSequence).not.toHaveBeenCalled();
  });

  it("updates only an owned sequence and verifies nested slide ownership", async () => {
    const slideId = "11111111-1111-4111-8111-111111111111";
    mocks.findSlides.mockResolvedValue([{ id: slideId }]);
    mocks.updateSequence.mockResolvedValue({ id: sequenceId, orderedSlideDefinitionIds: [slideId] });

    const response = await PATCH(new NextRequest("http://localhost/private", {
      method: "PATCH",
      body: JSON.stringify({ orderedSlideDefinitionIds: [slideId] }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findSequence).toHaveBeenCalledWith({ where: { id: sequenceId, chapterId } });
    expect(mocks.findSlides).toHaveBeenCalledWith({
      where: { id: { in: [slideId] }, chapterId },
      select: { id: true },
    });
    expect(mocks.updateSequence).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ updatedBy: "live-editor" }),
    }));
  });

  it("preserves an intentional empty deck when its slide ids are cleared", async () => {
    mocks.updateSequence.mockResolvedValue({ id: sequenceId, orderedSlideDefinitionIds: [] });

    const response = await PATCH(new NextRequest("http://localhost/private", {
      method: "PATCH",
      body: JSON.stringify({ orderedSlideDefinitionIds: [] }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.findSlides).not.toHaveBeenCalled();
    expect(mocks.updateSequence).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderedSlideDefinitionIds: [] }),
    }));
  });

  it("does not mutate when a sequence update names a foreign slide", async () => {
    mocks.findSlides.mockResolvedValue([]);
    const response = await PATCH(new NextRequest("http://localhost/private", {
      method: "PATCH",
      body: JSON.stringify({ orderedSlideDefinitionIds: ["11111111-1111-4111-8111-111111111111"] }),
    }), params);

    expect(response.status).toBe(404);
    expect(mocks.updateSequence).not.toHaveBeenCalled();
  });

  it("makes a deck the default by clearing the other defaults in one transaction", async () => {
    mocks.updateSequence.mockResolvedValue({ id: sequenceId, isDefault: true });

    const response = await PATCH(new NextRequest("http://localhost/private", {
      method: "PATCH",
      body: JSON.stringify({ isDefault: true }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateManySequences).toHaveBeenCalledWith({
      where: { chapterId, isDefault: true, NOT: { id: sequenceId } },
      data: { isDefault: false },
    });
    expect(mocks.updateSequence).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: sequenceId },
      data: expect.objectContaining({ isDefault: true, updatedBy: "live-editor" }),
    }));
    expect(mocks.updateManySequences.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.updateSequence.mock.invocationCallOrder[0],
    );
  });

  it("leaves other defaults alone when a patch does not set isDefault true", async () => {
    mocks.updateSequence.mockResolvedValue({ id: sequenceId, isDefault: false });

    const response = await PATCH(new NextRequest("http://localhost/private", {
      method: "PATCH",
      body: JSON.stringify({ isDefault: false }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateManySequences).not.toHaveBeenCalled();
  });
});
