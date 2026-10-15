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
  replace: vi.fn(),
  pathname: "/kronos/traffic-lights",
}));
vi.mock("next/navigation", () => ({
  useParams: () => (harness.slug ? { chapterSlug: harness.slug } : {}),
  usePathname: () => harness.pathname,
  useRouter: () => ({ replace: harness.replace }),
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
  harness.replace.mockReset();
  harness.pathname = "/kronos/traffic-lights";
  window.history.replaceState(null, "", "/");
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
        url.includes("resolve-landing")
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
    await act(async () => old.resolve(Response.json({ data: demo })));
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
      expect(fetch).toHaveBeenCalledTimes(status === 404 ? 2 : 1);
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
        Response.json({ data: url.includes("resolve-landing") ? kronos : demo }),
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

describe("S5.5 active last selection and retired URLs", () => {
  describe.each(["CHAPTER_ADMIN", "LT_MEMBER"])("retired %s session synchronization", (role) => {
    beforeEach(() => {
      harness.slug = "test-kronos";
      harness.pathname = "/test-kronos/showrunner";
      harness.session = { user: { id: "scoped", role, chapterId: demo.id } };
      vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("resolve-landing")
        ? Response.json({ data: kronos })
        : Response.json({ error: "Chapter not found" }, { status: 404 })));
    });

    it("waits for target ID and slug synchronization before preserving query/hash in navigation", async () => {
      window.history.replaceState(null, "", "/test-kronos/showrunner?period=2026-10#details");
      const pending = deferred<{ user: { chapterId: string; chapterSlug: string } }>();
      harness.update.mockImplementation(() => pending.promise);
      mount();
      await waitFor(() => expect(harness.update).toHaveBeenCalledWith({ chapterId: kronos.id }));
      expect(harness.replace).not.toHaveBeenCalled();
      expect(value()).toMatchObject({ id: null, loading: true });
      await act(async () => pending.resolve({ user: { chapterId: kronos.id, chapterSlug: "kronos" } }));
      await waitFor(() => expect(harness.replace).toHaveBeenCalledWith("/kronos/showrunner?period=2026-10#details"));
      expect(value().id).toBeNull();
    });

    it.each([
      null,
      { user: { chapterId: demo.id, chapterSlug: "test-kronos" } },
      { user: { chapterId: kronos.id, chapterSlug: "test-kronos" } },
    ])("refuses navigation if target synchronization is missing or mismatched: %j", async (session) => {
      harness.update.mockResolvedValue(session);
      mount();
      await waitFor(() => expect(value().loading).toBe(false));
      expect(value()).toMatchObject({ id: null, chapter: null });
      expect(value().error).toMatch(/activate this chapter/i);
      expect(harness.replace).not.toHaveBeenCalled();
    });
  });
  it("hides a cached default selection immediately when entering the login dispatch route", async () => {
    harness.slug = undefined;
    harness.pathname = "/admin/chapters";
    const pending = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ data: kronos }))
      .mockImplementation(() => pending.promise));
    const observed: Array<string | null> = [];
    function ObserveSelection() {
      const c = useChapterContext();
      observed.push(c.selectedChapterId);
      return <output data-testid="selection">{c.selectedChapterId ?? "loading"}</output>;
    }
    const view = render(<ChapterProvider><ObserveSelection /></ChapterProvider>);
    await waitFor(() => expect(screen.getByTestId("selection")).toHaveTextContent(kronos.id));
    observed.length = 0;
    harness.pathname = "/traffic-lights";
    view.rerender(<ChapterProvider><ObserveSelection /></ChapterProvider>);
    expect(observed).not.toContain(kronos.id);
    await act(async () => pending.resolve(Response.json({ data: demo })));
    await waitFor(() => expect(screen.getByTestId("selection")).toHaveTextContent(demo.id));
  });
  it("validates the user-scoped stored last chapter before exposing it", async () => {
    harness.slug = undefined;
    sessionStorage.setItem("selectedChapterId:admin", demo.id);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json({
      data: url.includes("resolve-landing") ? kronos : { ...demo, status: "INACTIVE" },
    })));
    mount();
    await waitFor(() => expect(value()).toMatchObject({ id: kronos.id, loading: false, error: null }));
    expect(fetch).toHaveBeenCalledWith("/api/chapters/resolve-landing?chapterId=test-id", expect.anything());
    expect(sessionStorage.getItem("selectedChapterId:admin")).toBe(kronos.id);
  });
  it("keeps an active last selection", async () => {
    harness.slug = undefined;
    sessionStorage.setItem("selectedChapterId:admin", demo.id);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: demo })));
    mount();
    await waitFor(() => expect(value()).toMatchObject({ id: demo.id, loading: false, error: null }));
  });
  it("has an empty, non-error selection when no active chapter exists", async () => {
    harness.slug = undefined;
    sessionStorage.setItem("selectedChapterId:admin", demo.id);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: null })));
    mount();
    await waitFor(() => expect(value()).toMatchObject({ id: null, loading: false, error: null }));
    expect(sessionStorage.getItem("selectedChapterId:admin")).toBeNull();
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("keeps %s on its own chapter without global fallback", async (role) => {
    harness.slug = undefined;
    harness.session = { user: { id: "member", role, chapterId: kronos.id } };
    sessionStorage.setItem("selectedChapterId:member", demo.id);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: kronos })));
    mount();
    await waitFor(() => expect(value().id).toBe(kronos.id));
    expect(fetch).toHaveBeenCalledWith("/api/chapters/kronos-id", expect.anything());
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("redirects a retired alias while preserving suffix and query, without publishing its target on the old URL", async () => {
    harness.slug = "test-kronos";
    harness.pathname = "/test-kronos/members";
    window.history.replaceState(null, "", "/test-kronos/members?search=A%26B&page=2");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("resolve-landing")
      ? Response.json({ data: kronos })
      : Response.json({ error: "Chapter not found" }, { status: 404 })));
    mount();
    await waitFor(() => expect(harness.replace).toHaveBeenCalledWith("/kronos/members?search=A%26B&page=2"));
    expect(value()).toMatchObject({ id: null, loading: true, error: null });
  });
  it("resolves INACTIVE URL chapters as aliases even when the old lookup returns HTTP 200", async () => {
    harness.slug = "test-kronos";
    harness.pathname = "/test-kronos/traffic-lights";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json({
      data: url.includes("resolve-landing") ? kronos : { ...demo, status: "INACTIVE" },
    })));
    mount();
    await waitFor(() => expect(harness.replace).toHaveBeenCalledWith("/kronos/traffic-lights"));
    expect(value().id).toBeNull();
  });
  it("ignores a late alias response after navigation to a different chapter", async () => {
    harness.slug = "test-kronos";
    harness.pathname = "/test-kronos/members";
    const pending = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("resolve-landing")) return pending.promise;
      if (url.endsWith("/test-kronos")) return Response.json({ error: "Chapter not found" }, { status: 404 });
      return Response.json({ data: kronos });
    }));
    const view = mount();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    harness.slug = "kronos";
    harness.pathname = "/kronos/members";
    view.rerender(<ChapterProvider><Consumer /></ChapterProvider>);
    await waitFor(() => expect(value().id).toBe(kronos.id));
    await act(async () => pending.resolve(Response.json({ data: demo })));
    expect(harness.replace).not.toHaveBeenCalled();
    expect(value().id).toBe(kronos.id);
  });
});
