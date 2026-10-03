import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useChapterScoringRules,
  useGlobalScoringRules,
  useUpdateChapterScoringRules,
  useUpdateGlobalScoringRules,
} from "../useScoringRules";
import type { UpdateScoringRulesInput } from "@/lib/validations/scoring-rules";

const state = vi.hoisted(() => ({
  actor: "actor-a" as string | null,
  revision: "revision-a",
  selectedChapterId: "chapter-a" as string | null,
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: state.actor
      ? { user: { id: state.actor, role: "SUPER_ADMIN", permissionRevision: state.revision } }
      : null,
    status: state.actor ? "authenticated" : "unauthenticated",
  }),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: state.selectedChapterId }),
}));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Provider({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const rules = (marker: string) => ({
  rules: [{ metricName: "attendance", thresholds: [], maxScore: 10, measurementPeriod: "weekly" as const, isActive: true, id: marker }],
  totalScoreThresholds: [],
});
const response = (data: unknown, status = 200) => new Response(
  JSON.stringify(status === 200 ? { data } : data),
  { status },
);
const update: UpdateScoringRulesInput = { rules: [] };

beforeEach(() => {
  state.actor = "actor-a";
  state.revision = "revision-a";
  state.selectedChapterId = "chapter-a";
});

afterEach(() => vi.unstubAllGlobals());

describe("scoring rule transport actor and chapter isolation", () => {
  it("uses the selected chapter only as an actor cache scope and never infers it into the global URL", async () => {
    let releaseA: ((value: Response) => void) | undefined;
    let signalA: AbortSignal | undefined;
    const fetch = vi.fn()
      .mockImplementationOnce((_url, options) => {
        signalA = options.signal;
        return new Promise<Response>((resolve) => { releaseA = resolve; });
      })
      .mockResolvedValueOnce(response(rules("actor-b")))
      .mockResolvedValueOnce(response(rules("actor-a-return")));
    vi.stubGlobal("fetch", fetch);

    const { result, rerender } = renderHook(() => useGlobalScoringRules(), { wrapper: wrapper() });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith(
      "/api/scoring-rules",
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );

    state.actor = "actor-b";
    state.revision = "revision-b";
    state.selectedChapterId = "chapter-b";
    rerender();
    await waitFor(() => expect(result.current.data?.data.rules[0].id).toBe("actor-b"));
    expect(signalA?.aborted).toBe(true);

    releaseA?.(response(rules("old-actor-a-private")));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.data?.data.rules[0].id).toBe("actor-b");

    state.actor = "actor-a";
    state.revision = "revision-a";
    state.selectedChapterId = "chapter-a";
    rerender();
    await waitFor(() => expect(result.current.data?.data.rules[0].id).toBe("actor-a-return"));
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("drops cached global rules when a live permission revision is revoked", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response(rules("allowed-before-revoke")))
      .mockResolvedValueOnce(response({ error: "Forbidden" }, 403));
    vi.stubGlobal("fetch", fetch);

    const { result, rerender } = renderHook(() => useGlobalScoringRules(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.data.rules[0].id).toBe("allowed-before-revoke"));

    state.revision = "revision-revoked";
    rerender();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not query or mutate while signed out", async () => {
    state.actor = null;
    state.selectedChapterId = null;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    const { result } = renderHook(() => ({
      rules: useChapterScoringRules("chapter-a"),
      update: useUpdateGlobalScoringRules(),
    }), { wrapper: wrapper() });

    expect(result.current.rules.fetchStatus).toBe("idle");
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => {
      await expect(result.current.update.mutateAsync(update)).rejects.toThrow("Sign in");
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("separates chapter reads and ignores a delayed foreign-chapter result", async () => {
    let releaseA: ((value: Response) => void) | undefined;
    let signalA: AbortSignal | undefined;
    const fetch = vi.fn()
      .mockImplementationOnce((_url, options) => {
        signalA = options.signal;
        return new Promise<Response>((resolve) => { releaseA = resolve; });
      })
      .mockResolvedValueOnce(response(rules("chapter-b")));
    vi.stubGlobal("fetch", fetch);

    const { result, rerender } = renderHook(
      ({ chapterId }) => useChapterScoringRules(chapterId),
      { initialProps: { chapterId: "chapter-a" }, wrapper: wrapper() },
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/chapters/chapter-a/scoring-rules",
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );

    state.selectedChapterId = "chapter-b";
    rerender({ chapterId: "chapter-b" });
    await waitFor(() => expect(result.current.data?.data.rules[0].id).toBe("chapter-b"));
    expect(signalA?.aborted).toBe(true);
    releaseA?.(response(rules("chapter-a-private")));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.data?.data.rules[0].id).toBe("chapter-b");
  });

  it("keeps global mutations chapter-neutral and aborts them when selected context changes", async () => {
    let release: ((value: Response) => void) | undefined;
    let signal: AbortSignal | undefined;
    const fetch = vi.fn().mockImplementation((_url, options) => {
      signal = options.signal;
      return new Promise<Response>((resolve) => { release = resolve; });
    });
    vi.stubGlobal("fetch", fetch);

    const { result, rerender } = renderHook(() => useUpdateGlobalScoringRules(), { wrapper: wrapper() });
    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.mutateAsync(update).catch((error) => error);
    });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/scoring-rules",
      expect.objectContaining({ method: "PUT", cache: "no-store", signal: expect.any(AbortSignal) }),
    );

    state.selectedChapterId = "chapter-b";
    rerender();
    await waitFor(() => expect(signal?.aborted).toBe(true));
    release?.(response(rules("late-global")));
    await expect(pending).resolves.toMatchObject({ name: "AbortError" });
  });

  it("aborts a pending chapter mutation when the actor or selected chapter changes", async () => {
    let release: ((value: Response) => void) | undefined;
    let signal: AbortSignal | undefined;
    const fetch = vi.fn().mockImplementation((_url, options) => {
      signal = options.signal;
      return new Promise<Response>((resolve) => { release = resolve; });
    });
    vi.stubGlobal("fetch", fetch);

    const { result, rerender } = renderHook(
      ({ chapterId }) => useUpdateChapterScoringRules(chapterId),
      { initialProps: { chapterId: "chapter-a" }, wrapper: wrapper() },
    );
    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.mutateAsync({ resetToGlobal: true }).catch((error) => error);
    });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/chapters/chapter-a/scoring-rules",
      expect.objectContaining({ method: "PUT", cache: "no-store", signal: expect.any(AbortSignal) }),
    );

    state.actor = "actor-b";
    state.revision = "revision-b";
    state.selectedChapterId = "chapter-b";
    rerender({ chapterId: "chapter-b" });
    await waitFor(() => expect(signal?.aborted).toBe(true));
    release?.(response(rules("late-chapter-a")));
    await expect(pending).resolves.toMatchObject({ name: "AbortError" });
  });
});
