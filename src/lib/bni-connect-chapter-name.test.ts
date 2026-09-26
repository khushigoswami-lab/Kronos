import { describe, expect, it } from "vitest";
import { resolveBniConnectChapterName } from "./bni-connect-chapter-name";

describe("resolveBniConnectChapterName", () => {
  it("uses the BNI Connect override when set", () => {
    expect(resolveBniConnectChapterName("Test_Kronos", "Kronos")).toBe("Kronos");
  });

  it("falls back to the chapter display name when override is empty", () => {
    expect(resolveBniConnectChapterName("Test_Kronos", null)).toBe("Test_Kronos");
    expect(resolveBniConnectChapterName("Test_Kronos", "  ")).toBe("Test_Kronos");
    expect(resolveBniConnectChapterName("Poseidon", undefined)).toBe("Poseidon");
  });

  it("trims both values", () => {
    expect(resolveBniConnectChapterName("  Test_Kronos  ", "  Kronos  ")).toBe("Kronos");
  });
});
