import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MutationObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";

type Query<T> = { data: T | undefined; isLoading: boolean; isError: boolean };
const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  save: vi.fn(),
  userRole: "CHAPTER_ADMIN",
  roles: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
  designations: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
  slides: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/export/download-text", () => ({ downloadTextFile: mocks.download }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", role: mocks.userRole, designations: [], allowedPages: [], permissionRevision: "rev-a" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a", selectedChapter: { id: "chapter-a", name: "Kronos", slug: "kronos" } }) }));
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => mocks.roles, useCreateRole: () => ({ mutateAsync: vi.fn() }), useUpdateRole: () => ({ mutateAsync: vi.fn() }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: vi.fn() }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => mocks.designations, useSaveDesignations: () => ({ mutateAsync: mocks.save }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [{ id: "member-new", firstName: "New", lastName: "Holder", company: "Fixture", status: "ACTIVE" }] }, isLoading: false }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => mocks.slides }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ preview: {}, review: { mutateAsync: vi.fn() }, apply: {}, undo: {} }) }));

const PRESIDENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const GREETER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const baseRole = { chapterId: "chapter-a", maxPerSlide: 1, maxSlidePages: null, displayMode: "ROLE_TITLE", assigneeCount: 0, lastUpdated: null, mappingRevision: 0, updatedAt: new Date(0).toISOString(), defaultTemplateSlug: null };
const roles = [
  { ...baseRole, id: PRESIDENT_ID, name: "President", slug: "president", allowMultiple: false, frequency: "TENURE", displayOrder: 1, isActive: true,
    slideMappings: [
      { id: "m1", slideId: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "single_person" },
      { id: "m2", slideId: "custom_old", displayOrder: 2, displayMode: "ROLE_TITLE", templateKey: "single_person" },
    ] },
  { ...baseRole, id: GREETER_ID, name: "Greeter", slug: "greeter", allowMultiple: true, frequency: "WEEKLY", displayOrder: 1, isActive: true, slideMappings: [] },
];
const designation = { id: "d1", chapterId: "chapter-a", roleDefinitionId: PRESIDENT_ID, memberId: "member-asha", title: null, isPrimary: true, order: 0, member: { firstName: "Asha", lastName: "Rao", company: "Fixture", category: "Fixture", status: "ACTIVE" } };
const slides = [
  { id: "s1", slideKey: "slide_04_president_announcement_1", label: "President Spot", isEnabled: true, isArchived: false },
  { id: "s2", slideKey: "custom_old", label: "Old Spot", isEnabled: false, isArchived: true },
];
const HEADER = "Role,Frequency,Role Status,Allows Several Holders,Holders,Holder Count,Active Holders,Linked Slides,Linked Slide Count";
// Fake clock: the last millisecond of epoch day 0, so the expected UTC stamp is 1970-01-01.
const FIXTURE_NOW_MS = 86_399_999;

function mount(client = new QueryClient()) { return render(<QueryClientProvider client={client}><Page /></QueryClientProvider>); }
const exportButton = () => screen.getByRole("button", { name: "Export CSV" });

// The mutation key that every assignment, role and slide-link write of chapter-a carries (written out on purpose:
// this key is the contract between the page and the hooks; the hook tests pin the same literal).
const CHAPTER_A_WRITE = ["assignment-writes", "chapter-a"] as const;

// Hold a write or a refetch open on the SAME QueryClient the page uses, so the page's own useIsMutating and
// useIsFetching see it. Each helper returns a function that lets the held work finish. A held write with no key is
// the same state as the notification bell's mark-as-read (a plain mutation without a key), also when it is paused offline.
async function holdWrite(client: QueryClient, mutationKey?: readonly unknown[]) {
  let release!: () => void;
  const observer = new MutationObserver(client, { mutationKey, mutationFn: () => new Promise<void>((resolve) => { release = resolve; }) });
  await act(async () => { void observer.mutate(); });
  return () => act(async () => { release(); });
}
// TanStack Query tells React about a change one timer turn later: wait one turn before asserting that NOTHING changed.
const settle = () => act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); });
async function holdRefetch(client: QueryClient, root: string) {
  let release!: () => void;
  await act(async () => {
    void client.fetchQuery({ queryKey: [root, "chapter-a"], queryFn: () => new Promise<null>((resolve) => { release = () => resolve(null); }) });
  });
  return () => act(async () => { release(); });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userRole = "CHAPTER_ADMIN";
  mocks.roles = { data: { data: roles }, isLoading: false, isError: false };
  mocks.designations = { data: { data: [designation] }, isLoading: false, isError: false };
  mocks.slides = { data: { data: slides }, isLoading: false, isError: false };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXTURE_NOW_MS);
});
afterEach(() => vi.useRealTimers());

// Shared CI runner load can push assignment page user-event flows past Vitest's default test timeout.
describe("D3-PAGE gates exports", { timeout: 15_000 }, () => {
  it("enables Export CSV, outside the editing fieldset, when the saved data is fully loaded", () => {
    mount();
    expect(exportButton()).toBeEnabled();
    expect(exportButton().closest("fieldset")).toBeNull();
    expect(exportButton()).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText(/Nothing Can Be Exported|Save Your Changes First|Still Loading|Saving in Progress|Reload This Page/)).not.toBeInTheDocument();
  });

  it("enables Export CSV for an ordinary read-only LT member (no assignments.manage needed)", () => {
    mocks.userRole = "LT_MEMBER";
    mount();
    expect(screen.getByRole("button", { name: "Link roles to slides" })).toBeDisabled();
    expect(exportButton()).toBeEnabled();
  });

  it.each([
    ["slides are still loading", () => { mocks.slides = { data: undefined, isLoading: true, isError: false }; }, "Still Loading Slides"],
    ["the slide read failed (for example no ppt.read)", () => { mocks.slides = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
    ["the role read failed", () => { mocks.roles = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
    ["the assignment read failed", () => { mocks.designations = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
  ])("disables Export CSV when %s", async (_name, arrange, reason) => {
    arrange();
    mount();
    expect(exportButton()).toBeDisabled();
    expect(screen.getByText(reason)).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription(reason);
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("disables Export CSV while there are unsaved changes and never exports them", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
    expect(exportButton()).toBeDisabled();
    expect(screen.getByText("Save Your Changes First")).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription("Save Your Changes First");
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
  });
});

describe("D3-PAGE exports saved data", { timeout: 15_000 }, () => {
  it("downloads one CSV named from the chapter slug and the UTC date, with a BOM, CRLF and one row per role", async () => {
    mount();
    await userEvent.click(exportButton());
    expect(mocks.download).toHaveBeenCalledTimes(1);
    const [fileName, text] = mocks.download.mock.calls[0];
    expect(fileName).toBe("assignments-kronos-1970-01-01.csv");
    expect(text).toBe(
      `\u{FEFF}${HEADER}\r\n`
      + "Greeter,Weekly,Active,Yes,Unassigned,0,0,,0\r\n"
      + "President,Tenure,Active,No,Asha Rao,1,1,President Spot,1\r\n",
    );
  });

  it("includes a new holder only after the save has completed", async () => {
    const names: Record<string, [string, string]> = { "member-asha": ["Asha", "Rao"], "member-new": ["New", "Holder"] };
    mocks.save.mockImplementation(async (input: { assignments: Array<{ memberId: string }> }) => ({
      data: input.assignments.map((row, index) => ({ ...row, id: `saved-${index}`, member: { firstName: names[row.memberId][0], lastName: names[row.memberId][1], status: "ACTIVE" } })),
    }));
    mount();
    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
    expect(exportButton()).toBeDisabled();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await userEvent.click(exportButton());
    const text = mocks.download.mock.calls[0][1] as string;
    expect(text).toContain("\r\nGreeter,Weekly,Active,Yes,New Holder,1,1,,0\r\n");
    expect(text).toContain("\r\nPresident,Tenure,Active,No,Asha Rao,1,1,President Spot,1\r\n");
  });

  it("shows an error message instead of crashing when the file cannot be created", async () => {
    mocks.download.mockImplementation(() => { throw new Error("blocked"); });
    mount();
    await userEvent.click(exportButton());
    expect(mocks.toast.error).toHaveBeenCalledWith("The Export File Could Not Be Created. Try Again.");
  });
});

describe("D3-PAGE waits for writes and refetches", { timeout: 15_000 }, () => {
  it("stays disabled from the start of a role or slide-link write until its refetch has finished", async () => {
    const client = new QueryClient();
    mount(client);
    expect(exportButton()).toBeEnabled();
    const finishWrite = await holdWrite(client, CHAPTER_A_WRITE);
    await waitFor(() => expect(exportButton()).toBeDisabled());
    expect(screen.getByText("Saving in Progress")).toBeVisible();
    const finishRefetch = await holdRefetch(client, "role-definitions");
    await finishWrite();
    await waitFor(() => expect(screen.getByText("Still Loading Assignment Data")).toBeVisible());
    expect(exportButton()).toBeDisabled();
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
    await finishRefetch();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    expect(screen.queryByText(/Saving in Progress|Still Loading Assignment Data/)).not.toBeInTheDocument();
  });

  it.each(["role-definitions", "designations", "slide-definitions"])("stays disabled while a %s refetch is running", async (root) => {
    const client = new QueryClient();
    mount(client);
    const finish = await holdRefetch(client, root);
    await waitFor(() => expect(exportButton()).toBeDisabled());
    expect(screen.getByText("Still Loading Assignment Data")).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription("Still Loading Assignment Data");
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
    await finish();
    await waitFor(() => expect(exportButton()).toBeEnabled());
  });
});

describe("D3-PAGE ignores unrelated pending mutations", { timeout: 15_000 }, () => {
  it.each([
    ["a mutation without a key (like the notification bell's mark-as-read)", undefined],
    ["an assignment write of another chapter", ["assignment-writes", "chapter-b"]],
    ["a mutation of another feature", ["seating", "chapter-a"]],
  ] as const)("keeps Export CSV enabled and working while %s is pending", async (_name, key) => {
    const client = new QueryClient();
    mount(client);
    const finish = await holdWrite(client, key);
    await settle();
    expect(client.isMutating()).toBe(1);
    expect(exportButton()).toBeEnabled();
    expect(screen.queryByText(/Saving in Progress|Still Loading/)).not.toBeInTheDocument();
    await userEvent.click(exportButton());
    expect(mocks.download).toHaveBeenCalledTimes(1);
    await finish();
    expect(exportButton()).toBeEnabled();
  });
});
