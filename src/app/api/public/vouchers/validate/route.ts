import { NextResponse } from "next/server";
/** Voucher eligibility and allocations are returned only by the authorized persisted quote endpoints. */
export async function GET() { return NextResponse.json({ error: "Request a purchase quote with your voucher code" }, { status: 410 }); }
