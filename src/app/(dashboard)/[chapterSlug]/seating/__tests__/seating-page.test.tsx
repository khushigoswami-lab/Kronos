import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SeatingPage from "../page";
import type { SeatingOrder } from "@/types/seating";

vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: { user: { id: "fixture-seating-actor", role: "SUPER_ADMIN", designations: [] } } }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter", isLoading: false }) }));
const alice = { id: "a", firstName: "Alice", lastName: "Zed" };
const bob = { id: "b", firstName: "Bob", lastName: "Able" };
let currentOrder: SeatingOrder;
let putFailure: boolean;
let releasePut: (() => void) | null;
let requestBodies: unknown[];
let publishedOrder: SeatingOrder | null;
let roles: Array<{ id: string; name: string; slug: string; allowMultiple: boolean; isActive: boolean }>;
let failRefreshAfterWrite: boolean;
let readsFail: boolean;

beforeEach(() => {
  currentOrder = { id: "draft", chapterId: "chapter", status: "DRAFT", monthLabel: "October", publishedAt: null, updatedAt: "2026-10-02T10:00:00.000Z", assignments: [{ seatNumber: 4, assignmentType: "FREE", member: alice, role: null, isVisitorAnchor: false }, { seatNumber: 23, assignmentType: "FREE", member: bob, role: null, isVisitorAnchor: false }] };
  putFailure = false;
  releasePut = null;
  requestBodies = [];
  publishedOrder = null;
  roles = [];
  failRefreshAfterWrite = false;
  readsFail = false;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      requestBodies.push(body);
      if (putFailure) {
        readsFail = failRefreshAfterWrite;
        return Response.json({ error: "This draft changed. Please retry." }, { status: 409 });
      }
      await new Promise<void>((resolve) => { releasePut = resolve; });
      currentOrder = { ...currentOrder, updatedAt: "2026-10-02T10:01:00.000Z", assignments: body.assignments.map((a: { seatNumber: number; memberId: string | null; assignmentType: "FREE" }) => ({ seatNumber: a.seatNumber, assignmentType: a.assignmentType, member: [alice, bob].find((m) => m.id === a.memberId) ?? null, role: null, isVisitorAnchor: false })) };
      readsFail = failRefreshAfterWrite;
      return Response.json({ data: currentOrder });
    }
    if (url.includes("layout-defaults")) return Response.json({ data: { ltSeats: 3, innerPerSide: 2, middlePerSide: 0, outerPerSide: 8, showrunnerMemberId: null, showrunnerMember: null, showrunner2MemberId: null, showrunner2Member: null, showrunner3MemberId: null, showrunner3Member: null } });
    if (url.includes("/members?")) return Response.json({ data: [bob, alice], pagination: { page: 1, limit: 200, total: 2, totalPages: 1 } });
    if (url.endsWith("/role-definitions")) return Response.json({ data: roles });
    if (url.endsWith("/seating")) return readsFail ? Response.json({ error: "Database read unavailable." }, { status: 503 }) : Response.json({ draft: currentOrder, published: publishedOrder });
    return Response.json({ data: [], pagination: { page: 1, totalPages: 1, total: 0, limit: 10 } });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><SeatingPage /></QueryClientProvider>);
}

describe("seating page recovery", () => {
  it("retains the occupied member when requesting a role lock", async () => {
    roles = [{ id: "r", name: "Coordinator", slug: "coordinator", allowMultiple: true, isActive: true }];
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "Seat 004: Alice Zed" }));
    await userEvent.selectOptions(screen.getByLabelText("Lock role"), "r");
    await userEvent.click(within(screen.getByRole("dialog", { name: /seat 004/i })).getByRole("button", { name: "Lock" }));
    await waitFor(() => expect(requestBodies).toHaveLength(1));
    expect(requestBodies[0]).toMatchObject({ assignments: expect.arrayContaining([{ seatNumber: 4, memberId: "a", assignmentType: "ROLE_LOCKED", roleDefinitionId: "r", isVisitorAnchor: false }]) });
    releasePut!();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /seat 004/i })).not.toBeInTheDocument());
  }, 15_000);
  it.each([false, true])("keeps the stale draft visible and blocks toolbar writes after a failed refresh (conflict: %s)", async (conflict) => {
    putFailure = conflict;
    failRefreshAfterWrite = true;
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "Seat 005: —" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: /seat 005/i })).getByRole("button", { name: /Alice Zed/ }));
    if (!conflict) {
      await waitFor(() => expect(requestBodies).toHaveLength(1));
      releasePut!();
    }
    await waitFor(() => expect(within(screen.getByRole("dialog", { name: /seat 005/i })).getByRole("alert")).toHaveTextContent(/refresh.*failed|failed.*refresh/i));
    for (const name of [/shuffle seating/i, /import file/i, /^publish$/i, /reset draft/i]) expect(screen.getByRole("button", { name })).toBeDisabled();
    readsFail = false;
    failRefreshAfterWrite = false;
    await userEvent.click(screen.getByRole("button", { name: /retry.*refresh|refresh.*seating/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /shuffle seating/i })).toBeEnabled());
    expect(requestBodies).toHaveLength(1);
  });
  it("shows the published occupant in a read only editor while a draft exists", async () => {
    publishedOrder = { ...currentOrder, id: "published", status: "PUBLISHED", assignments: [{ ...currentOrder.assignments[0], member: bob }] };
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "View published" }));
    await userEvent.click(screen.getByRole("button", { name: "Seat 004: Bob Able" }));
    const editor = screen.getByRole("dialog", { name: /seat 004/i });
    expect(within(editor).getByText("Bob Able")).toBeInTheDocument();
    expect(within(editor).queryByRole("button", { name: /clear|lock member/i })).not.toBeInTheDocument();
  });
  it("keeps every stored physical position visible even for a small roster", async () => {
    mount();
    expect(await screen.findByRole("button", { name: "Seat 023: Bob Able" })).toBeInTheDocument();
    expect(screen.queryByText(/visitor/i)).not.toBeInTheDocument();
  });
  it("moves a selected member to an empty position and blocks other writes until refresh", async () => {
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "Seat 005: —" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: /seat 005/i })).getByRole("button", { name: /Bob Able/ }));
    await waitFor(() => expect(requestBodies).toHaveLength(1));
    expect(screen.getByRole("button", { name: /shuffle seating/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /import (?:csv|file)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    releasePut!();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /seat 005/i })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Seat 005: Bob Able" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seat 023: —" })).toBeInTheDocument();
  });
  it("leaves a failed edit open with feedback and keeps the persisted members intact", async () => {
    putFailure = true;
    mount();
    await userEvent.click(await screen.findByRole("button", { name: "Seat 005: —" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: /seat 005/i })).getByRole("button", { name: /Alice Zed/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/draft.*refreshed.*retry/i);
    expect(screen.getByRole("dialog", { name: /seat 005/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seat 004: Alice Zed" })).toBeInTheDocument();
  });
});
