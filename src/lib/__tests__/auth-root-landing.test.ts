import { describe, it, expect } from "vitest";
import { authConfig } from "@/lib/auth.config";

function makeRequest(pathname: string) {
  const url = new URL(pathname, "http://localhost");
  return {
    nextUrl: url,
  } as { nextUrl: URL };
}

describe("auth authorized — public landing at /", () => {
  const authorized = authConfig.callbacks!.authorized!;

  it("allows unauthenticated visitors on /", () => {
    const result = authorized({
      auth: null,
      request: makeRequest("/") as never,
    });
    expect(result).toBe(true);
  });

  it("redirects authenticated visitors on / to /traffic-lights when chapterSlug is not in session", () => {
    const result = authorized({
      auth: {
        user: {
          id: "u1",
          role: "CHAPTER_ADMIN",
          chapterId: "c1",
          firstName: "Ada",
          lastName: "Lovelace",
          planKeys: ["traffic-lights"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/traffic-lights");
  });

  it("redirects authenticated visitors on / to their specific chapter traffic-lights", () => {
    const result = authorized({
      auth: {
        user: {
          id: "u1",
          role: "CHAPTER_ADMIN",
          chapterId: "c1",
          chapterSlug: "alpha",
          firstName: "Ada",
          lastName: "Lovelace",
          planKeys: ["traffic-lights"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/alpha/traffic-lights");
  });

  it("allows unauthenticated visitors on /welcome", () => {
    const result = authorized({
      auth: null,
      request: makeRequest("/welcome") as never,
    });
    expect(result).toBe(true);
  });

  it("redirects authenticated visitors on bare dashboard route /seating to their chapter /alpha/seating", () => {
    const result = authorized({
      auth: {
        user: {
          id: "u1",
          role: "CHAPTER_ADMIN",
          chapterId: "c1",
          chapterSlug: "alpha",
          firstName: "Ada",
          lastName: "Lovelace",
          planKeys: ["traffic-lights", "ppt"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/seating") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/alpha/seating");
  });

  it("redirects authenticated superadmin on / to chapter traffic-lights, not /admin", () => {
    const result = authorized({
      auth: {
        user: {
          id: "admin-1",
          role: "SUPER_ADMIN",
          chapterSlug: "kronos",
          firstName: "Super",
          lastName: "Admin",
          planKeys: ["traffic-lights", "ppt", "reports"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/kronos/traffic-lights");
    expect(response.headers.get("Location")).not.toContain("/admin");
  });

  it("redirects authenticated superadmin on /dashboard to chapter traffic-lights, not /admin", () => {
    const result = authorized({
      auth: {
        user: {
          id: "admin-1",
          role: "SUPER_ADMIN",
          chapterSlug: "kronos",
          firstName: "Super",
          lastName: "Admin",
          planKeys: ["traffic-lights", "ppt", "reports"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/dashboard") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/kronos/traffic-lights");
  });

  it("redirects authenticated superadmin on bare dashboard route /slide-manager to their chapter /alpha/slide-manager", () => {
    const result = authorized({
      auth: {
        user: {
          id: "admin-1",
          role: "SUPER_ADMIN",
          chapterSlug: "alpha",
          firstName: "Super",
          lastName: "Admin",
          planKeys: ["traffic-lights", "ppt", "reports"],
          renewalLockoutAt: null,
        },
      } as never,
      request: makeRequest("/slide-manager") as never,
    });
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("http://localhost/alpha/slide-manager");
  });
});
