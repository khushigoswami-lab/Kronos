import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { maySeeSettingsNavigation } from "@/lib/roles/settings-navigation";

const actors = [
  { name: "showrunner", role: "LT_MEMBER", designations: ["showrunner"], allowedPages: [], settings: 403 },
  { name: "showrunner+extended-lt", role: "LT_MEMBER", designations: ["showrunner", "extended-lt"], allowedPages: [], settings: 403 },
  { name: "restricted-grant LT", role: "LT_MEMBER", designations: [], allowedPages: ["/showrunner"], settings: 403 },
  { name: "plain LT", role: "LT_MEMBER", designations: [], allowedPages: [], settings: 200 },
  { name: "Chapter Admin", role: "CHAPTER_ADMIN", designations: [], allowedPages: [], settings: 200 },
  { name: "Super Admin", role: "SUPER_ADMIN", designations: [], allowedPages: [], settings: 200 },
  { name: "anonymous", role: "LT_MEMBER", designations: [], allowedPages: [], settings: 401 },
] as const;

describe("K62 server page boundary", () => {
  for (const actor of actors) {
    for (const page of ["roles", "assignments", "profile-reviews", "showrunner", "settings", "billing"]) {
      it(`${actor.name}: GET /qa-test/${page} server boundary`, async () => {
        const user = { ...actor, id: "k62-actor", chapterSlug: "qa-test", chapterId: "k62-chapter", planKeys: ["ppt"], pptSetupCompleted: true, pagePlanMap: { "/roles": "ppt" } };
        const result = await authConfig.callbacks!.authorized!({ auth: actor.name === "anonymous" ? null : { user }, request: new NextRequest(`http://localhost/qa-test/${page}`) } as never);
        const expected = actor.name === "anonymous" ? false
          : page === "settings" && actor.settings === 403 ? 307
          : page === "billing" && actor.role === "LT_MEMBER" ? false : true;
        if (typeof expected === "boolean") expect(result).toBe(expected);
        else {
          expect(result).toBeInstanceOf(Response);
          expect((result as Response).status).toBe(expected);
          expect((result as Response).headers.get("location")).toBe("http://localhost/login?error=AccessDenied");
        }
        console.info("K62_PAGE_RESULT " + JSON.stringify({ actor: actor.name, method: "GET", path: `/qa-test/${page}`, status: result instanceof Response ? result.status : null, callback: result === true ? "ALLOW" : result === false ? "DENY" : "RESPONSE", test: `${actor.name}: GET /qa-test/${page} server boundary` }));
      });
    }
  }

  it.each([
    { role: "LT_MEMBER" as const, designations: ["showrunner"] },
    { role: "LT_MEMBER" as const, designations: ["showrunner", "extended-lt"] },
  ])("the prior designation navigation fix hides Settings/Profile for $designations", actor => {
    expect(maySeeSettingsNavigation(actor)).toBe(false);
  });

  for (const actor of actors.slice(0, 3)) {
    for (const path of ["/qa-test/settings/scheduling", "/qa-test/settings/users", "/qa-test/settings/bni-login"]) {
      it(`${actor.name}: nested ${path} refuses a direct URL even with Settings in allowedPages`, async () => {
        const result = await authConfig.callbacks!.authorized!({
          auth: { user: { ...actor, id: "k62-actor", chapterId: "k62-chapter", chapterSlug: "qa-test", allowedPages: ["/showrunner", "/settings"], planKeys: ["ppt"], pptSetupCompleted: true } },
          request: new NextRequest(`http://localhost${path}`),
        } as never);
        expect(result).toBeInstanceOf(Response);
        expect((result as Response).status).toBe(307);
        expect((result as Response).headers.get("location")).toBe("http://localhost/login?error=AccessDenied");
      });
    }
  }

  for (const actor of actors) {
    it(`${actor.name}: Settings API returns JSON denial while blocked pages redirect to the configured error page`, async () => {
      const result = await authConfig.callbacks!.authorized!({
        auth: actor.name === "anonymous" ? null : { user: { ...actor, id: "k62-actor", chapterId: "k62-chapter", chapterSlug: "qa-test", planKeys: ["ppt"], pptSetupCompleted: true } },
        request: new NextRequest("http://localhost/api/chapters/k62-chapter/settings"),
      } as never);
      if (actor.name === "anonymous" || actor.settings === 403) {
        expect(result).toBeInstanceOf(Response);
        expect((result as Response).status).toBe(actor.name === "anonymous" ? 401 : 403);
        expect((result as Response).headers.get("content-type")).toContain("application/json");
        expect((result as Response).headers.has("location")).toBe(false);
        expect(await (result as Response).json()).toEqual({ error: actor.name === "anonymous" ? "Unauthorized" : "Forbidden" });
      } else expect(result).toBe(true);
    });
  }
});
