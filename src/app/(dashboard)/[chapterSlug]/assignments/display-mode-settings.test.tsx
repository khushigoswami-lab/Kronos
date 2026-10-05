import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, describe, expect, it, vi } from "vitest";
import Page from "./page";
import { DESIGNATION_DISPLAY_MODE_OPTIONS } from "@/lib/ppt/designation-template-registry";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", role: "SUPER_ADMIN", permissionRevision: "rev-a" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a" }) }));
const role = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Vice President", slug: "vice-president", allowMultiple: false, frequency: "TENURE", displayOrder: 0, isActive: true, maxPerSlide: 1, maxSlidePages: null, displayMode: "MEMBER_NAME", assigneeCount: 0, lastUpdated: null, slideMappings: [{ id: "m1", slideId: "slide_67_vp_announcement", displayOrder: 0, displayMode: "MEMBER_NAME", templateKey: "single_person" }], mappingRevision: 0, updatedAt: "2026-01-01", defaultTemplateSlug: null };
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => ({ data: { data: [role] }, isLoading: false }), useCreateRole: () => ({ mutateAsync: vi.fn() }), useUpdateRole: () => ({ mutateAsync: vi.fn(), isPending: false }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: vi.fn() }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => ({ data: { data: [] }, isLoading: false }), useSaveDesignations: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [] }, isLoading: false }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => ({ data: { data: [] } }) }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ preview: {}, review: { mutateAsync: vi.fn() }, apply: {}, undo: {} }) }));

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

describe("role settings subtitle mode", () => {
  it("offers all five modes with the shared labels", async () => {
    render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
    await userEvent.click(screen.getByRole("button", { name: "Settings for Vice President" }));
    await userEvent.click(await screen.findByRole("combobox", { name: "Slide display mode" }));
    const labels = within(await screen.findByRole("listbox")).getAllByRole("option").map((option) => option.textContent);
    expect(labels).toEqual(DESIGNATION_DISPLAY_MODE_OPTIONS.map((option) => option.label));
  });
});
