import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, describe, expect, it, vi } from "vitest";
import Page from "./page";
import { DESIGNATION_DISPLAY_MODE_OPTIONS } from "@/lib/ppt/designation-template-registry";

vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "kronos" }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useSession: () => ({
    data: { user: { id: "actor-a", role: "SUPER_ADMIN", chapterId: "chapter-a", permissionRevision: "rev-a" } },
    status: "authenticated",
  }),
}));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a", selectedChapter: { slug: "kronos" } }) }));
const role = { id: "role-gold", chapterId: "chapter-a", name: "Gold Sponsor", slug: "gold-sponsor", displayMode: "COMPANY_ONLY", maxPerSlide: 8, slideMappings: [] };
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => ({ data: { data: [role] } }), useUpdateRole: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => ({ data: { data: [] } }), useUpdateSlide: () => ({ mutateAsync: vi.fn() }), useDeleteSlide: () => ({ mutateAsync: vi.fn() }), useCreateSlide: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/useScoringRules", () => ({ useChapterScoringRules: () => ({ data: undefined }), useUpdateChapterScoringRules: () => ({ mutateAsync: vi.fn() }) }));

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

describe("sponsor rules subtitle mode", () => {
  it("offers all five modes with the shared labels and shows the role's current mode", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>
    );
    await userEvent.click(screen.getByRole("tab", { name: /Sponsor/i }));
    await userEvent.click((await screen.findAllByRole("button", { name: /Edit Rules/ }))[0]);
    const trigger = await screen.findByLabelText("Subtitle shown under member names");
    expect(trigger).toHaveTextContent("Company only");
    await userEvent.click(trigger);
    const labels = within(await screen.findByRole("listbox")).getAllByRole("option").map((option) => option.textContent);
    expect(labels).toEqual(DESIGNATION_DISPLAY_MODE_OPTIONS.map((option) => option.label));
  });
});
