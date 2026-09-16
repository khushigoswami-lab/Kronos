import { describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import PostMeetingPage from "./page";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

describe("PostMeetingPage", () => {
  it("redirects to chapter attendance", async () => {
    await PostMeetingPage({
      params: Promise.resolve({ chapterSlug: "test-chapter" }),
    });

    expect(redirect).toHaveBeenCalledWith("/test-chapter/attendance");
  });
});
