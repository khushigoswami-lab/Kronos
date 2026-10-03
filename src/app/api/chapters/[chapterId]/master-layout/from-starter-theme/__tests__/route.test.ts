import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  createLayout: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorize,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { masterLayout: { create: mocks.createLayout } },
}));

import { POST } from "../route";

const chapterId = "starter-theme-route-fixture";
const actor = {
  userId: "starter-theme-actor",
  chapterId,
  capabilities: ["ppt.edit"],
  permissionRevision: "fixture-revision",
};

let layouts: Array<Record<string, unknown>>;

function params() {
  return { params: Promise.resolve({ chapterId }) };
}

function request(starterThemeKey = "deep-navy") {
  return new NextRequest(`http://fixture.test/api/chapters/${chapterId}/master-layout/from-starter-theme`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ starterThemeKey }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  layouts = [];
  mocks.auth.mockResolvedValue({ user: { id: actor.userId } });
  mocks.authorize.mockResolvedValue({ ok: true, actor });
  mocks.createLayout.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    if (layouts.some((layout) => layout.name === data.name)) {
      throw new Prisma.PrismaClientKnownRequestError("unique name", {
        code: "P2002",
        clientVersion: "5.22.0",
      });
    }
    const layout = {
      id: `layout-${layouts.length + 1}`,
      ...data,
      document: structuredClone(data.document),
    };
    layouts.push(layout);
    return layout;
  });
});

describe("POST /api/chapters/[chapterId]/master-layout/from-starter-theme", () => {
  it("clones a starter document into a new layout attributed to the live actor", async () => {
    const response = await POST(request(), params());
    const theme = STARTER_THEMES.find((candidate) => candidate.key === "deep-navy")!;

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      layout: {
        chapterId,
        name: "Deep Navy",
        document: theme.document,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      },
    });
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
  });

  it("uses the atomic P2002 retry to suffix a second same-theme layout", async () => {
    const first = await POST(request(), params());
    const second = await POST(request(), params());

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    await expect(second.json()).resolves.toMatchObject({ layout: { name: "Deep Navy (2)" } });
    expect(mocks.createLayout).toHaveBeenCalledTimes(3);
  });

  it("returns the live-actor denial before a starter lookup or layout create", async () => {
    mocks.authorize.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(request(), params());

    expect(response.status).toBe(403);
    expect(mocks.createLayout).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown starter theme only after authorization", async () => {
    const response = await POST(request("does-not-exist"), params());

    expect(response.status).toBe(404);
    expect(mocks.createLayout).not.toHaveBeenCalled();
  });

  it("keeps cloned documents independent once the persistence boundary copies JSON", async () => {
    const first = await POST(request(), params());
    const second = await POST(request(), params());
    const firstLayout = (await first.json()).layout;
    const secondLayout = (await second.json()).layout;

    firstLayout.document.background = { type: "color", value: "#FF00FF" };

    expect(secondLayout.document.background).toEqual({ type: "color", value: "#0F172A" });
    expect(layouts[0].document).not.toBe(layouts[1].document);
  });
});
