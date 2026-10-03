import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockAuthorize,
  mockExecute,
  AutomationCommandConflictError,
  AutomationCommandValidationError,
} = vi.hoisted(() => {
  class AutomationCommandConflictError extends Error {}
  class AutomationCommandValidationError extends Error {}
  return {
    mockAuth: vi.fn(),
    mockAuthorize: vi.fn(),
    mockExecute: vi.fn(),
    AutomationCommandConflictError,
    AutomationCommandValidationError,
  };
});

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/bni-automation/commands", () => ({
  BNI_AUTOMATION_ACTIONS: [
    "VALIDATE",
    "ENABLE_SCHEDULE",
    "DISABLE_SCHEDULE",
    "START_INITIAL_SYNC",
    "RECONNECT",
  ],
  AutomationCommandConflictError,
  AutomationCommandValidationError,
  executeBniAutomationCommand: mockExecute,
}));

import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

function request(body: Record<string, string>) {
  return new Request(`http://localhost/api/chapters/${CHAPTER_ID}/bni-fetch/commands`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as never;
}

describe("POST /api/chapters/:chapterId/bni-fetch/commands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "admin-a", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-a", chapterId: CHAPTER_ID, capabilities: ["chapter.manage"] },
    });
    mockExecute.mockResolvedValue({
      action: "ENABLE_SCHEDULE",
      scheduleState: "ENABLED",
      queuedJobIds: [],
      replayed: false,
    });
  });

  it("requires the live chapter.manage capability before mutating a command", async () => {
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const response = await POST(
      request({ action: "ENABLE_SCHEDULE", idempotencyKey: "enable-1" }),
      params,
    );

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("submits the explicit operator command with its idempotency key", async () => {
    const response = await POST(
      request({ action: "ENABLE_SCHEDULE", idempotencyKey: "enable-1" }),
      params,
    );

    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockExecute).toHaveBeenCalledWith({
      action: "ENABLE_SCHEDULE",
      actorId: "admin-a",
      chapterId: CHAPTER_ID,
      idempotencyKey: "enable-1",
    });
  });

  it("returns 409 without another mutation when a key is reused for changed input", async () => {
    mockExecute.mockRejectedValue(
      new AutomationCommandConflictError("This idempotency key was already accepted for a different automation command."),
    );

    const response = await POST(
      request({ action: "DISABLE_SCHEDULE", idempotencyKey: "enable-1" }),
      params,
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: /idempotency key/i });
    expect(mockExecute).toHaveBeenCalledOnce();
  });

  it("returns 400 for an explicit enable that lacks configured credentials", async () => {
    mockExecute.mockRejectedValue(
      new AutomationCommandValidationError("BNI credentials must be configured before this automation command can run."),
    );

    const response = await POST(
      request({ action: "ENABLE_SCHEDULE", idempotencyKey: "enable-1" }),
      params,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: /credentials/i });
  });
});
