import { describe, expect, it } from "vitest";
import {
  buildPublicScoreboardShareMessage,
  whatsAppShareUrl,
} from "../public-scoreboard-share";

describe("buildPublicScoreboardShareMessage", () => {
  it("includes URL and PIN when configured", () => {
    const msg = buildPublicScoreboardShareMessage({
      chapterName: "Test Kronos",
      publicUrl: "https://bni.example.com/public/test-kronos",
      publicPin: "4821",
    });
    expect(msg).toContain("Test Kronos");
    expect(msg).toContain("https://bni.example.com/public/test-kronos");
    expect(msg).toContain("PIN to view: 4821");
  });

  it("omits PIN line when not set", () => {
    const msg = buildPublicScoreboardShareMessage({
      publicUrl: "https://bni.example.com/public/slug",
      publicPin: null,
    });
    expect(msg).not.toContain("PIN to view");
  });
});

describe("whatsAppShareUrl", () => {
  it("encodes message for wa.me", () => {
    const url = whatsAppShareUrl("hello world");
    expect(url).toBe("https://wa.me/?text=hello%20world");
  });
});
