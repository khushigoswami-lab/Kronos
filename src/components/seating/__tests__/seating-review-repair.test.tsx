import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assignment, CHAPTER, createSeatingFixture, M1, M2, ORDER, ROLE } from "@/app/api/chapters/[chapterId]/seating/[orderId]/randomize/__tests__/seating-db-fixture";

const boundary = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock("@/lib/prisma", () => ({ get prisma() { return boundary.db; } }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "admin", role: "SUPER_ADMIN" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: async () => ({ ok: true }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "SUPER_ADMIN", designations: [] } } }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", isLoading: false }) }));
import SeatingPage from "@/app/(dashboard)/[chapterSlug]/seating/page";
import { GET } from "@/app/api/chapters/[chapterId]/seating/route";
import { PUT } from "@/app/api/chapters/[chapterId]/seating/[orderId]/route";
import { loadPublishedSeatingMembers, resolveMemberCardRoster } from "@/lib/ppt/seating-members";
import type { MemberForSlide } from "@/lib/ppt/types";

let fixture: ReturnType<typeof createSeatingFixture>;
let legacy: { memberName: string }[];
let writes: { status: number; body: { assignments: ReturnType<typeof assignment>[]; expectedUpdatedAt: string } }[];
const params = { params: Promise.resolve({ chapterId: CHAPTER }) };

beforeEach(() => {
  fixture = createSeatingFixture();
  legacy = [];
  writes = [];
  fixture.state.assignments = [assignment(4, M1)];
  const findUnique = fixture.client.seatingOrder.findUnique;
  Object.assign(fixture.client.seatingOrder, {
    findFirst: async ({ where }: { where: { status: string } }) => fixture.state.order?.status === where.status ? findUnique({ where: { id: ORDER } }) : null,
  });
  boundary.db = Object.assign(fixture.client, {
    chapter: { findUnique: async () => ({ id: CHAPTER }) },
    seatingArrangement: { findMany: async () => legacy },
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const response = await PUT(new NextRequest(`http://localhost${url}`, { method: init.method, headers: init.headers, body: init.body }), { params: Promise.resolve({ chapterId: CHAPTER, orderId: ORDER }) });
      writes.push({ status: response.status, body: JSON.parse(String(init.body)) });
      return response;
    }
    if (url.endsWith("/seating")) return GET(new NextRequest(`http://localhost${url}`), params);
    if (url.includes("layout-defaults")) return Response.json({ data: fixture.state.layout });
    if (url.includes("/members?")) return Response.json({ data: fixture.state.roster.filter(m => m.status === "ACTIVE" && m.chapterId === CHAPTER), pagination: { page: 1, totalPages: 1, total: 3, limit: 200 } });
    if (url.endsWith("/role-definitions")) return Response.json({ data: fixture.state.roles });
    return Response.json({ data: [], pagination: { page: 1, totalPages: 1, total: 0, limit: 10 } });
  });
});
afterEach(() => vi.unstubAllGlobals());

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><SeatingPage /></QueryClientProvider>);
}
async function openInactive(type: "PERSON_LOCKED" | "ROLE_LOCKED", seated = false) {
  fixture.state.roster[0].status = "INACTIVE";
  fixture.state.assignments = [assignment(4, M1, { assignmentType: type, roleDefinitionId: type === "ROLE_LOCKED" ? ROLE : null })];
  if (seated) fixture.state.assignments.push(assignment(5, M2));
  mount();
  await userEvent.click(await screen.findByRole("button", { name: /Seat 004: Alice Alpha.*inactive - replace/i }));
  return screen.getByRole("dialog", { name: /Seat 004/i });
}

describe("06B atomic inactive removal through page/editor/hooks/PUT/store", () => {
  for (const type of ["PERSON_LOCKED", "ROLE_LOCKED"] as const) {
    it.each(["clear", "replace unseated", "replace seated"])(`${type}: %s removes the inactive occupant in exactly one successful save`, async action => {
      const editor = await openInactive(type, action === "replace seated");
      const controls = within(editor);
      await userEvent.click(controls.getByRole("button", { name: action === "clear" ? "Clear seat" : /Bob Beta/i }));
      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0].status).toBe(200);
      expect(writes[0].body.expectedUpdatedAt).toBe("2026-10-02T10:00:00.000Z");
      expect(writes[0].body.assignments).toEqual(action === "clear" ? [] : [{ seatNumber: 4, memberId: M2, assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false }]);
      expect(fixture.state.assignments).toEqual(action === "clear" ? [] : [assignment(4, M2)]);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.queryByText("inactive - replace")).not.toBeInTheDocument();
    });
  }
  it("refuses a stale atomic replacement and leaves stored assignments intact", async () => {
    const editor = await openInactive("ROLE_LOCKED", true);
    fixture.state.order!.updatedAt = new Date("2026-10-02T11:00:00.000Z");
    const before = structuredClone(fixture.state);
    await userEvent.click(within(editor).getByRole("button", { name: /Bob Beta/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].status).toBe(409);
    expect(fixture.state).toEqual(before);
    expect(await within(editor).findByRole("alert")).toBeVisible();
  });
  it("refuses a target published between read and replacement", async () => {
    const editor = await openInactive("PERSON_LOCKED");
    fixture.state.order!.status = "PUBLISHED";
    const before = structuredClone(fixture.state);
    await userEvent.click(within(editor).getByRole("button", { name: /Bob Beta/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].status).toBe(403);
    expect(fixture.state).toEqual(before);
  });
  it("rolls back atomic replacement when storage fails after deleting old assignments", async () => {
    const editor = await openInactive("ROLE_LOCKED", true);
    const update = fixture.client.seatingOrder.update;
    fixture.client.seatingOrder.update = async query => {
      await update(query);
      throw new Error("Test storage failure after assignment deletion and creation");
    };
    const before = structuredClone(fixture.state);
    await userEvent.click(within(editor).getByRole("button", { name: /Bob Beta/i }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].status).toBe(500);
    expect(fixture.state).toEqual(before);
    expect(await within(editor).findByRole("alert")).toBeVisible();
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("keeps normal ACTIVE %s controls behind explicit unlocking", async type => {
    fixture.state.assignments = [assignment(4, M1, { assignmentType: type, roleDefinitionId: type === "ROLE_LOCKED" ? ROLE : null })];
    mount();
    await userEvent.click(await screen.findByRole("button", { name: /Seat 004: Alice Alpha/i }));
    const editor = within(screen.getByRole("dialog"));
    expect(editor.getByRole("button", { name: "Unlock Member" })).toBeEnabled();
    expect(editor.queryByRole("button", { name: "Clear seat" })).not.toBeInTheDocument();
    expect(editor.queryByRole("button", { name: /Bob Beta/i })).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });
  it("offers removal instead of an intermediate unlock or role change for an inactive holder", async () => {
    const editor = await openInactive("PERSON_LOCKED", true);
    expect(within(editor).queryByRole("button", { name: "Unlock Member" })).not.toBeInTheDocument();
    expect(within(editor).queryByLabelText("Lock role")).not.toBeInTheDocument();
    expect(within(editor).getByRole("button", { name: "Clear seat" })).toBeEnabled();
  });
});

describe("06B legacy selection failure through generator selection/API/page", () => {
  it.each(["mixed valid/unmatched", "ambiguous name"])("warns of zero member cards and unknown seating counts for %s", async scenario => {
    fixture.state.assignments = [];
    legacy = scenario === "mixed valid/unmatched" ? [{ memberName: "Alice Alpha" }, { memberName: "Missing Member" }] : [{ memberName: "Alice Alpha" }];
    if (scenario === "ambiguous name") Object.assign(fixture.state.roster[1], { firstName: "Alice.", lastName: "Alpha" });
    const selected = await loadPublishedSeatingMembers(CHAPTER);
    expect(selected).toEqual([]);
    const plan = resolveMemberCardRoster(fixture.state.roster as unknown as MemberForSlide[], {}, selected!);
    expect(plan.plannedCount).toBe(0);
    const body = await (await GET(new NextRequest("http://localhost/seating"), params)).json();
    expect(body.deckImpact).toMatchObject({ source: "LEGACY", legacySourceUnresolved: true, droppedSeats: [], unseatedActiveMemberIds: [] });
    mount();
    expect(await screen.findByText(/legacy seating.*unresolved or ambiguous/i)).toBeVisible();
    expect(screen.getByText(/zero member cards/i)).toBeVisible();
    expect(screen.getByText(/seated.*unseated.*counts.*unknown/i)).toBeVisible();
    expect(screen.queryByText(/ACTIVE members? (?:is|are) unseated/i)).not.toBeInTheDocument();
  });
  it("keeps resolved legacy and no-source paths distinguishable from failure", async () => {
    fixture.state.assignments = [];
    legacy = [{ memberName: "Alice Alpha" }];
    const resolved = await (await GET(new NextRequest("http://localhost/seating"), params)).json();
    expect(resolved.deckImpact).toMatchObject({ source: "LEGACY", legacySourceUnresolved: false, unseatedActiveMemberIds: [M2, fixture.state.roster[2].id] });
    legacy = [];
    const absent = await (await GET(new NextRequest("http://localhost/seating"), params)).json();
    expect(absent.deckImpact).toMatchObject({ source: "ACTIVE_MEMBERS", legacySourceUnresolved: false });
  });
});
