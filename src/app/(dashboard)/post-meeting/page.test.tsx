import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import PostMeetingPage from "./page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    throw new Promise(() => {});
  },
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/usePostMeetingReport", () => ({
  usePostMeetingReport: vi.fn(),
  useCompleteMeeting: vi.fn(),
}));

describe("PostMeetingPage", () => {
  it("renders a loading fallback when search params suspend", () => {
    render(<PostMeetingPage />);

    expect(screen.getByTestId("post-meeting-loading")).toBeInTheDocument();
  });
});
