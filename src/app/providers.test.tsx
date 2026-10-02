import { act, render, screen, waitFor } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  session: { user: { id: "admin-a", role: "SUPER_ADMIN", chapterId: null, permissionRevision: "rev-1" } } as {
    user: { id: string; role: string; chapterId: string | null; permissionRevision: string };
  },
  selectedChapterId: "chapter-a",
}));

vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useSession: () => ({ data: harness.session, status: "authenticated" }),
}));
vi.mock("next-themes", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("@/contexts/ChapterContext", () => ({
  ChapterProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useChapterContext: () => ({ selectedChapterId: harness.selectedChapterId }),
}));

import { Providers } from "./providers";

beforeEach(() => {
  harness.session = {
    user: { id: "admin-a", role: "SUPER_ADMIN", chapterId: null, permissionRevision: "rev-1" },
  };
  harness.selectedChapterId = "chapter-a";
});

function Probe() {
  const result = useQuery({
    queryKey: ["actor-sensitive"],
    queryFn: () => Promise.resolve(`${harness.session.user.id}:${harness.selectedChapterId}`),
  });
  return <output>{result.data ?? "loading"}</output>;
}

describe("Providers", () => {
  it("recreates the query cache when a different actor logs in", async () => {
    const view = render(
      <Providers><Probe /></Providers>,
    );
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("admin-a:chapter-a"));

    await act(async () => {
      harness.session = { user: { id: "member-b", role: "LT_MEMBER", chapterId: "chapter-b", permissionRevision: "rev-2" } };
      view.rerender(<Providers><Probe /></Providers>);
    });

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("member-b:chapter-a"));
  });

  it("recreates Super Admin cache state after an explicit chapter switch", async () => {
    const view = render(<Providers><Probe /></Providers>);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("admin-a:chapter-a"));

    await act(async () => {
      harness.session = { user: { id: "admin-a", role: "SUPER_ADMIN", chapterId: null, permissionRevision: "rev-1" } };
      harness.selectedChapterId = "chapter-b";
      view.rerender(<Providers><Probe /></Providers>);
    });

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("admin-a:chapter-b"));
  });
});
