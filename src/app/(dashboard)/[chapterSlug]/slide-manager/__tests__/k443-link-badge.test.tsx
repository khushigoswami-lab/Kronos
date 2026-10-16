import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import type { SlideHealthRow } from "@/lib/ppt/slide-health";

const state = vi.hoisted(() => ({ slides: [] as SlideDefinition[], health: [] as SlideHealthRow[] }));
const mutation = { mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false };
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useSlideDefinitions: () => ({ data: { data: state.slides, sections: ["Opening"] }, isLoading: false }),
  useUpdateSlide: () => mutation, useReorderSlides: () => mutation, useCreateSlide: () => mutation,
  useDeleteSlide: () => mutation, useCloneSlide: () => mutation, useRestoreSlides: () => mutation,
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter" }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN" } } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({}), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: state.health } }) }));
vi.mock("@/hooks/useSlideSections", () => ({ useSlideSections: () => ({ sections: ["Opening"] }) }));
vi.mock("../SlideContentPanel", () => ({ SlideContentPanel: () => null }));
vi.mock("../SlidePreviewPanel", () => ({ SlidePreviewPanel: () => null }));
vi.mock("../SequencesPanel", () => ({ SequencesPanel: () => null }));
vi.mock("@/components/ppt/GenerateDeckPanel", () => ({ GenerateDeckPanel: () => null }));
vi.mock("@/components/slide-manager/AddSlideDialog", () => ({ AddSlideDialog: () => null }));
import SlideManagerPage from "../page";

beforeEach(() => {
  window.history.replaceState({}, "", "/fixture/slide-manager");
  state.slides = [{ id: "custom", chapterId: "chapter", slideKey: "custom", label: "Committee",
    slideType: "STATIC", section: "Opening", templateKey: "image_slide", displayOrder: 1,
    isEnabled: true, isCustom: true, masterLayoutId: null, config: {} }];
  state.health = [];
});

it.each([undefined, "OK", "UNMAPPED"] as const)("unlinked custom STATIC card shows No role linked with health %s", (status) => {
  if (status) state.health = [{ slideId: "custom", label: "Committee", type: "STATIC", section: "Opening", status }];
  render(<SlideManagerPage />);
  expect(screen.getByRole("link", { name: "No role linked" })).toHaveAttribute("href", "/assignments");
  expect(screen.queryByText("Image slide")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Preview Committee" })).toBeEnabled();
});

it("replaces Unmapped with No role linked for an unlinked custom DESIGNATION", () => {
  state.slides = [{ ...state.slides[0], slideType: "DESIGNATION" }];
  state.health = [{
    slideId: "custom", label: "Committee", type: "DESIGNATION", section: "Opening",
    status: "UNMAPPED", issue: "No role linked. Link a role in the Assignments page.",
  }];
  render(<SlideManagerPage />);
  expect(screen.getByRole("link", { name: "No role linked" })).toHaveAttribute("href", "/assignments");
  expect(screen.queryByText("Unmapped")).not.toBeInTheDocument();
});

it("linked custom STATIC card keeps the actual role badge", () => {
  state.health = [{ slideId: "custom", label: "Committee", type: "STATIC", section: "Opening", status: "OK",
    linkedRole: { id: "role-1", name: "Sponsor Committee", memberCount: 3 } }];
  render(<SlideManagerPage />);
  expect(screen.getByRole("link", { name: "Go to role Sponsor Committee in Assignments" })).toHaveAttribute("href", "/assignments?highlight=role-1");
  expect(screen.queryByText("No role linked")).not.toBeInTheDocument();
});

it("linked custom DESIGNATION card keeps the actual mapped role badge", () => {
  state.slides = [{ ...state.slides[0], slideType: "DESIGNATION" }];
  state.health = [{ slideId: "custom", label: "Committee", type: "DESIGNATION", section: "Opening", status: "OK",
    linkedRole: { id: "role-2", name: "Chapter President", memberCount: 1 } }];
  render(<SlideManagerPage />);
  expect(screen.getByRole("link", { name: "Go to role Chapter President in Assignments" })).toHaveAttribute("href", "/assignments?highlight=role-2");
  expect(screen.queryByText("No role linked")).not.toBeInTheDocument();
});
