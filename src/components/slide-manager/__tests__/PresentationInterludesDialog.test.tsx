import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PresentationInterludesDialog } from "../PresentationInterludesDialog";
import type { PresentationInterludeSource } from "../PresentationInterludesDialog";

const chapterId = "chapter-interludes";
const choices = [
  { source: { kind: "power_slots" as const }, label: "Power Slots", lanes: ["weekly" as const] },
  { source: { kind: "fastest_finger_first" as const }, label: "Fastest Finger First", lanes: ["rnt" as const] },
  { source: { kind: "static_slide" as const, slideDefinitionId: "slide-a" }, label: "Break A" },
  { source: { kind: "static_slide" as const, slideDefinitionId: "slide-b" }, label: "Break B" },
];

function getResponse(
  configuration: {
    version: 1;
    weekly?: PresentationInterludeSource[];
    rnt?: PresentationInterludeSource[];
  } = { version: 1 },
  responseChoices = choices,
) {
  return new Response(JSON.stringify({ configuration, revision: "revision-1", choices: responseChoices }), { status: 200 });
}

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: "Presentation breaks" }));
  await screen.findByRole("dialog");
}

describe("PresentationInterludesDialog", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("fetches configuration only after the dialog opens", async () => {
    const fetch = vi.mocked(global.fetch).mockResolvedValueOnce(getResponse());
    render(<PresentationInterludesDialog chapterId={chapterId} />);

    expect(fetch).not.toHaveBeenCalled();
    await openDialog();

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      `/api/chapters/${chapterId}/presentation-interludes`,
      expect.objectContaining({ method: "GET" }),
    ));
    expect(screen.getByLabelText("Weekly presentation Keep current")).toBeChecked();
    expect(screen.getByLabelText("Referrals and testimonials Keep current")).toBeChecked();
  });

  it("saves independent None and ordered Choose lanes with the server revision", async () => {
    const onSaved = vi.fn();
    const fetch = vi.mocked(global.fetch)
      .mockResolvedValueOnce(getResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ configuration: { version: 1 } }), { status: 200 }));
    render(<PresentationInterludesDialog chapterId={chapterId} onSaved={onSaved} />);
    await openDialog();

    await waitFor(() => expect(screen.getByLabelText("Weekly presentation Choose")).toBeEnabled());
    fireEvent.click(screen.getByLabelText("Weekly presentation Choose"));
    expect(screen.queryByLabelText("Choose Fastest Finger First for Weekly presentation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Choose Break A for Weekly presentation"));
    fireEvent.click(screen.getByLabelText("Choose Break B for Weekly presentation"));
    fireEvent.click(screen.getByRole("button", { name: "Move Break B up in Weekly presentation" }));
    fireEvent.click(screen.getByLabelText("Referrals and testimonials Choose"));
    expect(screen.queryByLabelText("Choose Power Slots for Referrals and testimonials")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Choose Break A for Referrals and testimonials")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Referrals and testimonials None"));
    fireEvent.click(screen.getByRole("button", { name: "Save presentation breaks" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1]).toEqual([
      `/api/chapters/${chapterId}/presentation-interludes`,
      expect.objectContaining({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          configuration: {
            version: 1,
            weekly: [
              { kind: "static_slide", slideDefinitionId: "slide-b" },
              { kind: "static_slide", slideDefinitionId: "slide-a" },
            ],
            rnt: [],
          },
          ifMatch: "revision-1",
        }),
      }),
    ]);
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });

  it("keeps the draft visible and requires reopen or reload on a revision conflict", async () => {
    const onSaved = vi.fn();
    const fetch = vi.mocked(global.fetch)
      .mockResolvedValueOnce(getResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "stale" }), { status: 409 }));
    render(<PresentationInterludesDialog chapterId={chapterId} onSaved={onSaved} />);
    await openDialog();

    await waitFor(() => expect(screen.getByLabelText("Weekly presentation None")).toBeEnabled());
    fireEvent.click(screen.getByLabelText("Weekly presentation None"));
    fireEvent.click(screen.getByRole("button", { name: "Save presentation breaks" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/reopen or reload/i);
    expect(screen.getByLabelText("Weekly presentation None")).toBeChecked();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("cancels unsaved edits and reloads the server draft when reopened", async () => {
    const fetch = vi.mocked(global.fetch)
      .mockResolvedValueOnce(getResponse({ version: 1, weekly: [{ kind: "static_slide", slideDefinitionId: "slide-a" }] }))
      .mockResolvedValueOnce(getResponse({ version: 1, weekly: [{ kind: "static_slide", slideDefinitionId: "slide-a" }] }));
    render(<PresentationInterludesDialog chapterId={chapterId} />);
    await openDialog();

    await waitFor(() => expect(screen.getByLabelText("Weekly presentation Choose")).toBeChecked());
    fireEvent.click(screen.getByLabelText("Weekly presentation None"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel presentation breaks" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await openDialog();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Weekly presentation Choose")).toBeChecked();
    expect(screen.getByLabelText("Choose Break A for Weekly presentation")).toBeChecked();
  });

  it("clears the old chapter draft when an open dialog cannot load a new chapter", async () => {
    const fetch = vi.mocked(global.fetch)
      .mockResolvedValueOnce(getResponse({ version: 1, weekly: [{ kind: "static_slide", slideDefinitionId: "slide-a" }] }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    const { rerender } = render(<PresentationInterludesDialog chapterId="chapter-a" />);
    await openDialog();

    await waitFor(() => expect(screen.getByLabelText("Choose Break A for Weekly presentation")).toBeChecked());
    rerender(<PresentationInterludesDialog chapterId="chapter-b" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be loaded/i);
    expect(screen.getByRole("button", { name: "Save presentation breaks" })).toBeDisabled();
    expect(screen.queryByLabelText("Choose Break A for Weekly presentation")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("removes an unavailable stored static slide while preserving the remaining choices", async () => {
    const visibleChoices = choices.filter(
      (choice) => choice.source.kind === "static_slide" && choice.source.slideDefinitionId === "slide-a",
    );
    const fetch = vi.mocked(global.fetch)
      .mockResolvedValueOnce(getResponse(
        {
          version: 1,
          weekly: [
            { kind: "static_slide", slideDefinitionId: "disabled-slide" },
            { kind: "static_slide", slideDefinitionId: "slide-a" },
          ],
        },
        visibleChoices,
      ))
      .mockResolvedValueOnce(new Response(JSON.stringify({ configuration: { version: 1 } }), { status: 200 }));
    render(<PresentationInterludesDialog chapterId={chapterId} />);
    await openDialog();

    expect(screen.getByText("Add an image or video slide and upload its media to make it available here.")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Remove Saved static slide from Weekly presentation" }));
    fireEvent.click(screen.getByRole("button", { name: "Save presentation breaks" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1]).toEqual([
      `/api/chapters/${chapterId}/presentation-interludes`,
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          configuration: {
            version: 1,
            weekly: [{ kind: "static_slide", slideDefinitionId: "slide-a" }],
          },
          ifMatch: "revision-1",
        }),
      }),
    ]);
  });
});
