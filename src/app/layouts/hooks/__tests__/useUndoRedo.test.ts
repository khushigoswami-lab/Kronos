import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { useUndoRedo } from "../useUndoRedo";

describe("useUndoRedo", () => {
  it("commit() after set() in the same tick pushes the just-set value, not a stale one", () => {
    // Regression test: reproduces the drag-and-drop "snaps back after drop"
    // bug. A real drag calls set() on every mousemove (many times) then
    // commit() once on drop — often in the same synchronous event handler
    // or the same React batch. commit() used to read `current` via a
    // closure captured on the last completed render, so calling set() then
    // commit() back-to-back (before a re-render flushed) pushed a stale
    // value instead of the one just set().
    const { result } = renderHook(() => useUndoRedo({ x: 0 }));

    act(() => {
      result.current.set({ x: 1 });
      result.current.set({ x: 2 });
      result.current.set({ x: 3 });
      result.current.commit();
    });

    expect(result.current.current).toEqual({ x: 3 });
    expect(result.current.canUndo).toBe(true);

    act(() => {
      result.current.undo();
    });
    expect(result.current.current).toEqual({ x: 0 });
  });

  it("commit() is a no-op when nothing was set since the last commit/push", () => {
    const { result } = renderHook(() => useUndoRedo({ x: 0 }));

    act(() => {
      result.current.commit();
    });

    expect(result.current.canUndo).toBe(false);
  });

  it("push() advances history and set()+commit() after it still commits the latest set() value", () => {
    const { result } = renderHook(() => useUndoRedo({ x: 0 }));

    act(() => {
      result.current.push({ x: 10 });
    });
    expect(result.current.current).toEqual({ x: 10 });

    act(() => {
      result.current.set({ x: 11 });
      result.current.set({ x: 12 });
      result.current.commit();
    });

    expect(result.current.current).toEqual({ x: 12 });

    act(() => {
      result.current.undo();
    });
    expect(result.current.current).toEqual({ x: 10 });
  });
});
