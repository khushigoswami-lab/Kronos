import { describe, expect, it } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return {
    nextUrl: new URL(`https://example.test${pathname}`),
  } as any;
}

describe("K6.2 Showrunner presentation parity auth gating", () => {
  it("allows a Showrunner with limited allowedPages to access /assignments, /roles, and /profile-reviews", async () => {
    const auth = {
      user: {
        role: "LT_MEMBER",
        chapterSlug: "kronos",
        planKeys: ["ppt"],
        designations: ["showrunner", "extended-lt"],
        allowedPages: ["/showrunner", "/slide-manager", "/seating", "/layouts", "/slide-rules"],
      },
    } as any;

    // Direct access to presentation pages should return true (allowed)
    for (const page of ["/kronos/assignments", "/kronos/roles", "/kronos/profile-reviews"]) {
      const result = await authConfig.callbacks!.authorized!({
        auth,
        request: makeRequest(page),
      } as any);
      expect(result).toBe(true);
    }
  });

  it("redirects an ordinary LT member without Showrunner away from ungranted presentation pages", async () => {
    const auth = {
      user: {
        role: "LT_MEMBER",
        chapterSlug: "kronos",
        planKeys: ["ppt"],
        designations: ["attendance-coordinator"],
        allowedPages: ["/attendance"],
      },
    } as any;

    const result: any = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/kronos/assignments"),
    } as any);

    // Should redirect away rather than returning true
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toContain("/kronos/attendance");
  });
});
