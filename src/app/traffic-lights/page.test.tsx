import { render, waitFor, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  replace: vi.fn(),
  session: { user: { id: "sa", role: "SUPER_ADMIN" } } as { user: { id: string; role: string } } | null,
  status: "authenticated",
  context: {
    selectedChapter: { id: "k", slug: "kronos" } as { id: string; slug: string } | null,
    isLoading: false,
    chapterError: null as string | null,
    retryChapter: vi.fn(),
  },
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: h.session, status: h.status }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.replace }),
  useSearchParams: () => new URLSearchParams("period=2026-10&search=A%26B"),
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => h.context }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import TrafficLightsLanding from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  h.session = { user: { id: "sa", role: "SUPER_ADMIN" } };
  h.status = "authenticated";
  h.context.selectedChapter = { id: "k", slug: "kronos" };
  h.context.isLoading = false;
  h.context.chapterError = null;
});
describe("validated traffic lights login dispatch", () => {
  it("waits for chapter selection instead of dispatching from a stale session", () => {
    h.context.isLoading = true;
    render(<TrafficLightsLanding />);
    expect(h.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/loading chapter/i);
  });
  it("lands on the validated chapter and preserves search parameters", async () => {
    render(<TrafficLightsLanding />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights?period=2026-10&search=A%26B"));
  });
  it("preserves another active last chapter", async () => {
    h.context.selectedChapter = { id: "a", slug: "alpha" };
    render(<TrafficLightsLanding />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/alpha/traffic-lights?period=2026-10&search=A%26B"));
  });
  it("routes a Super Admin with no active chapters to administration", async () => {
    h.context.selectedChapter = null;
    render(<TrafficLightsLanding />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/admin/chapters"));
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("keeps %s on its authorized chapter", async (role) => {
    h.session!.user.role = role;
    render(<TrafficLightsLanding />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights?period=2026-10&search=A%26B"));
  });
  it("offers recovery when chapter lookup temporarily fails", () => {
    h.context.chapterError = "Unable to resolve an active chapter.";
    render(<TrafficLightsLanding />);
    expect(h.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /chapter administration/i })).toHaveAttribute("href", "/admin/chapters");
  });
  it("routes unauthenticated users to login", async () => {
    h.session = null;
    h.status = "unauthenticated";
    render(<TrafficLightsLanding />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/login"));
  });
});
