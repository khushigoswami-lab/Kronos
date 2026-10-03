import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { getActiveRoleDefaults, RoleDefaultError } from "@/lib/roles/role-default-versions";

export async function GET() {
  const access = await authorizePlatformAction(await auth(), "role-defaults.manage");
  if (!access.ok) return access.response;
  try { return NextResponse.json({ data: await getActiveRoleDefaults() }, { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    if (error instanceof RoleDefaultError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Role defaults read failed", error);
    return NextResponse.json({ error: "Role defaults could not be loaded. Try again." }, { status: 500 });
  }
}
