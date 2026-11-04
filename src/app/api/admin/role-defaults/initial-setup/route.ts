import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { initializeRoleDefaultsFromCatalog, RoleDefaultError } from "@/lib/roles/role-default-versions";

// The only accepted body. It names what is being set up, so a stray or forged POST cannot trigger it by accident.
const setupRequestSchema = z.object({ source: z.literal("role-catalog") }).strict();

export async function POST(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), "role-defaults.manage");
  if (!access.ok) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 }); }
  const parsed = setupRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid initial setup request", details: parsed.error.issues }, { status: 400 });
  try {
    return NextResponse.json({ data: await initializeRoleDefaultsFromCatalog(access.actor.userId) }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof RoleDefaultError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Role defaults initial setup failed", error);
    return NextResponse.json({ error: "Role defaults could not be set up. Try again." }, { status: 500 });
  }
}
