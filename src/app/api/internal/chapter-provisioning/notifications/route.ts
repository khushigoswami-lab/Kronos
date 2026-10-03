import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendChapterProvisionedSetupEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { processPendingChapterProvisioningNotifications } from "@/lib/roles/chapter-provisioning-notification-processor";

function hasWorkerApiKey(request: NextRequest): boolean {
  const expected = process.env.WORKER_API_KEY;
  const supplied = request.headers.get("x-api-key");
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

/** Called only by the authenticated worker loop; no public or GET processing surface. */
export async function POST(request: NextRequest) {
  if (!hasWorkerApiKey(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await processPendingChapterProvisioningNotifications({
    prisma,
    deliver: async ({ recipientEmail, recipientName, chapterName }) => {
      await sendChapterProvisionedSetupEmail({ to: recipientEmail, recipientName, chapterName });
    },
  });
  return NextResponse.json({ data: result });
}
