import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useConfirmDiscard } from "../useConfirmDiscard";

describe("useConfirmDiscard", () => {
  it("closes clean editors immediately", () => {
    const close = vi.fn();
    const { result } = renderHook(() => useConfirmDiscard(false, close));
    act(() => result.current.requestClose());
    expect(close).toHaveBeenCalledOnce();
    expect(result.current.showConfirmDialog).toBe(false);
  });
  it("Cancel retains a dirty editor; Discard closes it", () => {
    const close = vi.fn();
    const { result } = renderHook(() => useConfirmDiscard(true, close));
    act(() => result.current.requestClose());
    expect(result.current.showConfirmDialog).toBe(true);
    expect(close).not.toHaveBeenCalled();
    act(() => result.current.cancelDiscard());
    expect(result.current.showConfirmDialog).toBe(false);
    expect(close).not.toHaveBeenCalled();
    act(() => result.current.requestClose());
    act(() => result.current.confirmDiscard());
    expect(close).toHaveBeenCalledOnce();
    expect(result.current.showConfirmDialog).toBe(false);
  });
  it("uses the current dirty value and close callback", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(({ dirty, close }) => useConfirmDiscard(dirty, close), {
      initialProps: { dirty: true, close: first },
    });
    rerender({ dirty: false, close: second });
    act(() => result.current.requestClose());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});
