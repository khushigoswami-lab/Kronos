// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadTextFile } from "../download-text";

type UrlWithBlobApi = typeof URL & { createObjectURL?: unknown; revokeObjectURL?: unknown };
const urlApi = URL as UrlWithBlobApi;
const readBytes = (blob: Blob) => new Promise<Uint8Array>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
  reader.onerror = () => reject(reader.error);
  reader.readAsArrayBuffer(blob);
});
const original = { create: urlApi.createObjectURL, revoke: urlApi.revokeObjectURL };

describe("D3-DOWNLOAD saves text as a file", () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();
  let clicked: Array<{ download: string; href: string; inDom: boolean }>;
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createObjectURL.mockReset().mockReturnValue("blob:fixture-1");
    revokeObjectURL.mockReset();
    urlApi.createObjectURL = createObjectURL;
    urlApi.revokeObjectURL = revokeObjectURL;
    clicked = [];
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href, inDom: document.body.contains(this) });
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.useRealTimers();
    urlApi.createObjectURL = original.create;
    urlApi.revokeObjectURL = original.revoke;
  });

  it("clicks one temporary link that carries the file name and the blob address, then removes it", () => {
    downloadTextFile("assignments-example.csv", "a,b\r\n");
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([{ download: "assignments-example.csv", href: "blob:fixture-1", inDom: true }]);
    expect(document.querySelectorAll("a[download]")).toHaveLength(0);
  });

  it("puts the exact text and the CSV type into the blob", async () => {
    downloadTextFile("x.csv", "\u{FEFF}namé,\"quoted\"\r\n");
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = await readBytes(blob);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe("namé,\"quoted\"\r\n");
  });

  it("revokes the object URL after the click, not in the same tick", () => {
    vi.useFakeTimers();
    downloadTextFile("x.csv", "a\r\n");
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture-1");
  });

  it("still removes the link and revokes the URL when the click fails", () => {
    vi.useFakeTimers();
    clickSpy.mockImplementation(() => { throw new Error("blocked"); });
    expect(() => downloadTextFile("x.csv", "a\r\n")).toThrow("blocked");
    expect(document.querySelectorAll("a")).toHaveLength(0);
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture-1");
  });
});
