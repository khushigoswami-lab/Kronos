import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { ChapterProvider, useChapterContext } from "../ChapterContext";
import type { Chapter } from "@/hooks/useChapters";
const harness = vi.hoisted(() => ({
  slug: undefined as string | undefined,
  session: {
    user: { id: "admin", role: "SUPER_ADMIN", chapterId: "test-id" },
  } as { user: { id: string; role: string; chapterId: string | null } } | null,
  status: "authenticated",
  update: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useParams: () => (harness.slug ? { chapterSlug: harness.slug } : {}),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: harness.session,
    status: harness.status,
    update: harness.update,
  }),
}));
function chapter(id: string, slug: string, name = slug): Chapter {
  return {
    id,
    slug,
    name,
    membershipFee: 0,
    currency: "INR",
    timezone: "Asia/Kolkata",
    meetingDay: "WEDNESDAY",
    status: "ACTIVE",
    settings: {},
    createdAt: "2026-10-02",
    updatedAt: "2026-10-02",
    _count: { members: 0, users: 0 },
  };
}
const kronos = chapter("kronos-id", "kronos", "Kronos");
const demo = chapter("test-id", "test-kronos", "Kronos1");
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
function Consumer() {
  const c = useChapterContext();
  return (
    <>
      <output data-testid="context">
        {JSON.stringify({
          chapter: c.selectedChapter?.name ?? null,
          id: c.selectedChapterId,
          loading: c.isLoading,
          error:
            (c as unknown as { chapterError?: string | null }).chapterError ??
            null,
        })}
      </output>
      <button onClick={() => c.setSelectedChapter(demo)}>Pick demo</button>
      <button
        onClick={() =>
          c.setSelectedChapter({ ...kronos, name: "Kronos Updated" })
        }
      >
        Update chapter name
      </button>
      <button
        onClick={() =>
          (c as unknown as { retryChapter: () => void }).retryChapter()
        }
      >
        Retry chapter
      </button>
    </>
  );
}
function mount() {
  return render(
    <ChapterProvider>
      <Consumer />
    </ChapterProvider>,
  );
}
function value() {
  return JSON.parse(screen.getByTestId("context").textContent!);
}
beforeEach(() => {
  harness.slug = "kronos";
  harness.status = "authenticated";
  harness.session = {
    user: { id: "admin", role: "SUPER_ADMIN", chapterId: "test-id" },
  };
  harness.update.mockReset();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());
describe("chapter URL resolution", () => {
  it("uses the URL instead of a stored/default chapter", async () => {
    sessionStorage.setItem("selectedChapterId:admin", demo.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: kronos })),
    );
    mount();
    await waitFor(() =>
      expect(value()).toMatchObject({
        chapter: "Kronos",
        id: kronos.id,
        loading: false,
      }),
    );
    expect(fetch).toHaveBeenCalledWith(
      "/api/chapters/kronos",
      expect.anything(),
    );
  });
  it("rejects a response for a different slug with an explicit error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: demo })),
    );
    mount();
    await waitFor(() => expect(value().loading).toBe(false));
    expect(value()).toMatchObject({ chapter: null, id: null });
    expect(value().error).toMatch(/match|chapter/i);
  });
  it("ignores a late default response after an explicit route resolves", async () => {
    harness.slug = undefined;
    const old = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.includes("?")
          ? old.promise
          : Promise.resolve(Response.json({ data: kronos })),
      ),
    );
    const view = mount();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    harness.slug = "kronos";
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    await waitFor(() => expect(value().id).toBe(kronos.id));
    await act(async () => old.resolve(Response.json({ data: [demo] })));
    expect(value()).toMatchObject({
      chapter: "Kronos",
      id: kronos.id,
      loading: false,
    });
    expect(sessionStorage.getItem("selectedChapterId:admin")).toBe(kronos.id);
  });
  it("ignores late responses while rapidly switching between chapter URLs", async () => {
    const old = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/kronos")
          ? old.promise
          : Promise.resolve(Response.json({ data: demo })),
      ),
    );
    const view = mount();
    harness.slug = "test-kronos";
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    await waitFor(() => expect(value().id).toBe(demo.id));
    await act(async () => old.resolve(Response.json({ data: kronos })));
    expect(value()).toMatchObject({
      chapter: "Kronos1",
      id: demo.id,
      loading: false,
    });
    expect(sessionStorage.getItem("selectedChapterId:admin")).toBe(demo.id);
  });
  it("keeps loading until the new route resolves and hides the old chapter immediately", async () => {
    const pending = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/kronos")
          ? Promise.resolve(Response.json({ data: kronos }))
          : pending.promise,
      ),
    );
    const view = mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    harness.slug = "test-kronos";
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    expect(value()).toMatchObject({ chapter: null, id: null, loading: true });
    await act(async () => pending.resolve(Response.json({ data: demo })));
    await waitFor(() => expect(value().id).toBe(demo.id));
  });
  it("does not publish a picker choice on a URL for another chapter", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: kronos })),
    );
    mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    await act(async () =>
      screen.getByRole("button", { name: "Pick demo" }).click(),
    );
    expect(value()).toMatchObject({ chapter: null, id: null, loading: true });
  });

  it("retains legitimate updates to the chapter currently named in the URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: kronos })),
    );
    mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    await act(async () =>
      screen.getByRole("button", { name: "Update chapter name" }).click(),
    );
    expect(value()).toMatchObject({
      chapter: "Kronos Updated",
      id: kronos.id,
      loading: false,
    });
  });
  it("waits for selector navigation instead of syncing back to the previous URL", async () => {
    harness.session = {
      user: {
        id: "chapter-admin",
        role: "CHAPTER_ADMIN",
        chapterId: kronos.id,
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json({ data: url.endsWith("/kronos") ? kronos : demo }),
      ),
    );
    const view = mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    await act(async () =>
      screen.getByRole("button", { name: "Pick demo" }).click(),
    );
    harness.session = {
      user: { ...harness.session!.user, chapterId: demo.id },
    };
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    await act(async () => {});
    expect(harness.update).not.toHaveBeenCalled();
    expect(value()).toMatchObject({ id: null, loading: true });
    harness.slug = demo.slug;
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    await waitFor(() =>
      expect(value()).toMatchObject({ id: demo.id, loading: false }),
    );
  });

  it("does not refetch or clear the chapter on unchanged session polling", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: kronos })),
    );
    const view = mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    harness.session = { user: { ...harness.session!.user } };
    harness.update = vi.fn();
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(value().id).toBe(kronos.id);
  });
  it.each([403, 404, 503])(
    "shows a route error and never falls back to another chapter for HTTP %i",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          Response.json({ error: "Chapter unavailable" }, { status }),
        ),
      );
      mount();
      await waitFor(() => expect(value().loading).toBe(false));
      expect(value()).toMatchObject({ chapter: null, id: null });
      expect(value().error).toBeTruthy();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
  it("retries a failed route lookup", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ error: "Unavailable" }, { status: 503 }),
        )
        .mockResolvedValueOnce(Response.json({ data: kronos })),
    );
    mount();
    await waitFor(() => expect(value().loading).toBe(false));
    await act(async () =>
      screen.getByRole("button", { name: "Retry chapter" }).click(),
    );
    await waitFor(() =>
      expect(value()).toMatchObject({
        id: kronos.id,
        loading: false,
        error: null,
      }),
    );
  });
  it("clears chapter identity on logout and ignores outstanding responses", async () => {
    const pending = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending.promise),
    );
    const view = mount();
    harness.session = null;
    harness.status = "unauthenticated";
    view.rerender(
      <ChapterProvider>
        <Consumer />
      </ChapterProvider>,
    );
    await act(async () => pending.resolve(Response.json({ data: kronos })));
    expect(value()).toMatchObject({ chapter: null, id: null, loading: false });
  });
  it("does not read a prior actor's selected chapter", async () => {
    harness.slug = undefined;
    harness.session = {
      user: { id: "member-b", role: "SUPER_ADMIN", chapterId: null },
    };
    sessionStorage.setItem("selectedChapterId:admin", demo.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json({ data: url.includes("?") ? [kronos] : demo }),
      ),
    );

    mount();

    await waitFor(() => expect(value()).toMatchObject({ id: kronos.id, loading: false }));
    expect(sessionStorage.getItem("selectedChapterId:member-b")).toBe(kronos.id);
    expect(sessionStorage.getItem("selectedChapterId:admin")).toBe(demo.id);
  });
  it("does not expose a route chapter before a supporting-admin session sync completes", async () => {
    harness.session = {
      user: { id: "chapter-admin", role: "CHAPTER_ADMIN", chapterId: demo.id },
    };
    const synced = deferred<unknown>();
    harness.update.mockImplementation(() => synced.promise);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: kronos })),
    );
    mount();
    await waitFor(() =>
      expect(harness.update).toHaveBeenCalledWith({ chapterId: kronos.id }),
    );
    expect(value()).toMatchObject({ id: null, loading: true });
    await act(async () => {
      harness.session = {
        user: { ...harness.session!.user, chapterId: kronos.id },
      };
      synced.resolve(harness.session);
    });
    await waitFor(() =>
      expect(value()).toMatchObject({ id: kronos.id, loading: false }),
    );
  });
});
