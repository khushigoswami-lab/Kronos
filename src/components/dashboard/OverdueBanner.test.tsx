import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { OverdueBanner } from "./OverdueBanner";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: vi.fn() }));
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";

function renderBanner() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><OverdueBanner /></QueryClientProvider>);
}

describe("OverdueBanner", () => {
  beforeEach(() => {
    vi.mocked(useSession).mockReturnValue({ data: { user: { id: "user-1" } } } as never);
    vi.mocked(useChapterContext).mockReturnValue({
      selectedChapter: { id: "chapter-1", slug: "chapter-one" },
    } as never);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("renders nothing when the live module response has no grace or expired module", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { modules: [{ key: "ppt", state: "ACTIVE" }] } }) }));
    const { container } = renderBanner();
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the due module and chapter-bound billing link for a live grace response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { modules: [{ key: "ppt", state: "GRACE" }] } }) }));
    renderBanner();
    expect(await screen.findByRole("status")).toHaveTextContent("Renewal due: ppt");
    expect(screen.getByRole("link", { name: /review module renewal/i })).toHaveAttribute("href", "/chapter-one/billing");
  });
});
