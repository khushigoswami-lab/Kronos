import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";

const retired = [
  "/api/ppt",
  "/api/ppt/members",
  "/api/ppt/stats",
  "/api/ppt/seating-arrangement",
];

async function authorize(pathname: string) {
  const callback = authConfig.callbacks?.authorized;
  if (!callback) throw new Error("authorized callback is required");
  return callback({
    auth: null,
    request: new NextRequest(`http://localhost${pathname}`),
  } as never);
}

describe("retired PPT API middleware exception", () => {
  it.each(retired)("allows the exact retired endpoint to reach its bodyless 410 handler: %s", async (pathname) => {
    await expect(authorize(pathname)).resolves.toBe(true);
  });

  it.each([
    "/api/ppt/auto-generate",
    "/api/ppt/jobs/foreign-job",
    "/api/ppt/members/extra",
    "/api/pptx",
  ])("keeps every other PPT-like path private: %s", async (pathname) => {
    const response = await authorize(pathname);
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(401);
  });
});
