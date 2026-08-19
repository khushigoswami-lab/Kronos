import { describe, it, expect, vi } from "vitest";
import { nextMeetingNumber } from "../next-meeting-number";

describe("nextMeetingNumber", () => {
  it("returns 1 when the chapter has no completed meetings", async () => {
    const count = vi.fn().mockResolvedValue(0);
    const n = await nextMeetingNumber({ meetingCompletion: { count } }, "ch-1");
    expect(n).toBe(1);
    expect(count).toHaveBeenCalledWith({ where: { chapterId: "ch-1" } });
  });

  it("returns count + 1 after completed meetings", async () => {
    const count = vi.fn().mockResolvedValue(11);
    expect(await nextMeetingNumber({ meetingCompletion: { count } }, "ch-1")).toBe(12);
  });
});
