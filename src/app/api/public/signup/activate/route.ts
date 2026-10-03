import { NextResponse } from "next/server";
export async function POST() { return NextResponse.json({ error: "Use the bound purchase checkout" }, { status: 410 }); }
