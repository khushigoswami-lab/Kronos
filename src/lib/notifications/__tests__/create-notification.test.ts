import { describe, it, expect, vi, beforeEach } from "vitest";
import { createNotification } from "../create-notification";

describe("createNotification", () => {
  const create = vi.fn();
  const prisma = { notification: { create } };

  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({ id: "n1", title: "Hello" });
  });

  it("creates a notification for a chapter user", async () => {
    await createNotification(prisma, {
      chapterId: "ch-1",
      userId: "u1",
      title: "Meeting complete",
      body: "Report is ready",
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        chapterId: "ch-1",
        userId: "u1",
        title: "Meeting complete",
        body: "Report is ready",
      },
    });
  });
});
