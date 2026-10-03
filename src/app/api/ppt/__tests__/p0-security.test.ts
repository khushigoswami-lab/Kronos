import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import * as pptLegacy from "../route";
import * as membersLegacy from "../members/route";
import * as statsLegacy from "../stats/route";
import * as seatingLegacy from "../seating-arrangement/route";

type LegacyModule = Record<string, (request: NextRequest) => Promise<Response> | Response>;

const legacyEndpoints: Array<{ name: string; module: LegacyModule }> = [
  { name: "/api/ppt", module: pptLegacy },
  { name: "/api/ppt/members", module: membersLegacy },
  { name: "/api/ppt/stats", module: statsLegacy },
  { name: "/api/ppt/seating-arrangement", module: seatingLegacy },
];

describe("B12 legacy global PPT endpoints", () => {
  for (const { name, module } of legacyEndpoints) {
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
      it(`${name} ${method} is a bodyless 410 without invoking a global service`, async () => {
        const handler = module[method];
        expect(handler, `${name} must explicitly retire ${method}`).toBeTypeOf("function");

        const response = await handler(
          new NextRequest(`http://localhost${name}?chapterId=foreign-chapter`, {
            method,
            headers: method === "POST" || method === "PUT" || method === "PATCH"
              ? { "content-type": "application/json" }
              : undefined,
            body: method === "POST" || method === "PUT" || method === "PATCH"
              ? JSON.stringify({ chapterId: "foreign-chapter", slides: { secret: true } })
              : undefined,
          }),
        );

        expect(response.status).toBe(410);
        expect(await response.text()).toBe("");
      });
    }
  }
});
