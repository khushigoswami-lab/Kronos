import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { roleDefaultPublishSchema } from "@/lib/roles/role-default-validation";
import { publishRoleDefaults, RoleDefaultError } from "@/lib/roles/role-default-versions";

export async function POST(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), "role-defaults.manage");
  if (!access.ok) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 }); }
  const parsed = roleDefaultPublishSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid role-default snapshot", details: parsed.error.issues }, { status: 400 });
  try {
    return NextResponse.json({ data: await publishRoleDefaults(parsed.data, access.actor.userId) }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof RoleDefaultError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Role defaults publication failed", error);
    return NextResponse.json({ error: "Role defaults could not be published. Your draft has been retained." }, { status: 500 });
  }
}
