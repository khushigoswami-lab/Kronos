import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PublicRntUploader } from "./PublicRntUploader";
afterEach(() => vi.unstubAllGlobals());
it("results show the actual returned lock time and meeting date, in Kolkata time", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ downloadId: "synthetic", meetingDate: "2026-10-14", lockedAt: "2026-10-13T16:15:00Z", swapped: ["Synthetic Member"], notFound: [], unchanged: [], duplicates: [], slidesSkipped: 0 }), { status: 200 })));
  const { container } = render(<PublicRntUploader token="synthetic" chapterName="Synthetic" isLocked={true} meetingDate="2026-10-14" lockedAtIso="2026-10-13T16:00:00Z" scheduledLockFormatted="Tuesday 21:30 IST" />);
  const input = container.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File(["synthetic"], "presentation.pptx")] } });
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByText("R&T Numbers Updated");
  expect(screen.getByText(/Meeting Date:/).textContent).toContain("2026-10-14");
  expect(screen.getByText(/Meeting Date:/).textContent).toContain("09:45");
  expect(screen.getByRole("link", { name: /Download Swapped Deck/ })).toHaveAttribute("href", "/api/public/synthetic/rnt/download/synthetic");
});
