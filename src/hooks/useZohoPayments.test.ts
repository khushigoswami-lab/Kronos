import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useZohoPayments, ZPAYMENTS_SDK_URL } from "./useZohoPayments";

describe("useZohoPayments", () => {
  beforeEach(() => {
    delete window.ZPayments;
    document.head.querySelectorAll('script[data-zpayments="1"]').forEach((el) => el.remove());
  });

  afterEach(() => {
    delete window.ZPayments;
    document.head.querySelectorAll('script[data-zpayments="1"]').forEach((el) => el.remove());
  });

  it("injects the Zoho Payments SDK script and marks isLoaded on onload", () => {
    const { result } = renderHook(() => useZohoPayments());

    expect(result.current.isLoaded).toBe(false);
    expect(result.current.loadError).toBeNull();

    const script = document.head.querySelector('script[data-zpayments="1"]') as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.src).toBe(ZPAYMENTS_SDK_URL);
    expect(script?.async).toBe(true);

    act(() => {
      script?.onload?.(new Event("load"));
    });

    expect(result.current.isLoaded).toBe(true);
    expect(result.current.loadError).toBeNull();
  });

  it("sets loadError when the SDK script fails to load", () => {
    const { result } = renderHook(() => useZohoPayments());
    const script = document.head.querySelector('script[data-zpayments="1"]') as HTMLScriptElement | null;

    act(() => {
      script?.onerror?.(new Event("error"));
    });

    expect(result.current.isLoaded).toBe(false);
    expect(result.current.loadError).toContain("Failed to load Zoho Payments SDK");
  });

  it("reuses existing window.ZPayments without appending a duplicate script", () => {
    window.ZPayments = function MockZPayments() {};

    const { result } = renderHook(() => useZohoPayments());

    expect(result.current.isLoaded).toBe(true);
    expect(result.current.loadError).toBeNull();
    expect(document.head.querySelectorAll('script[data-zpayments="1"]')).toHaveLength(0);
  });

  it("reuses existing script[data-zpayments='1'] without appending a duplicate script", () => {
    const existing = document.createElement("script");
    existing.dataset.zpayments = "1";
    document.head.appendChild(existing);

    const { result } = renderHook(() => useZohoPayments());

    expect(result.current.isLoaded).toBe(true);
    expect(document.head.querySelectorAll('script[data-zpayments="1"]')).toHaveLength(1);
  });
});
