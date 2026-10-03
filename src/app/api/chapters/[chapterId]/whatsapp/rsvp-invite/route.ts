import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import { createNotification } from "@/lib/notifications/create-notification";
import {
  sendWhatsAppTemplate,
  WHATSAPP_TEMPLATE_RSVP,
} from "@/lib/whatsapp/cloud-api";
import { resolveWhatsAppCredentials } from "@/lib/whatsapp/credentials";

type RouteParams = { params: Promise<{ chapterId: string }> };

const bodySchema = z.object({
  meetingDate: z.string().refine((value) => parseCalendarDate(value) !== null, "Invalid calendar date (YYYY-MM-DD)"),
});

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        name: true,
        slug: true,
        whatsappPhoneNumberId: true,
        whatsappTokenCiphertext: true,
        whatsappTokenIv: true,
      },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const credentials = await resolveWhatsAppCredentials(chapter);
    if (!credentials) {
      return NextResponse.json(
        {
          error: "WhatsApp Cloud API is not configured",
          fallback: "wa.me",
        },
        { status: 400 },
      );
    }

    const members = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: {
        phone: true,
        profile: { select: { phoneNumber: true } },
      },
    });

    const origin = request.nextUrl.origin;
    const shareUrl = `${origin}/meeting/${chapter.slug}?date=${parsed.data.meetingDate}`;
    const phones = members
      .map((m) => m.phone || m.profile?.phoneNumber)
      .filter((p): p is string => !!p);

    let sent = 0;
    const errors: string[] = [];
    for (const phone of phones) {
      const result = await sendWhatsAppTemplate({
        credentials,
        to: phone,
        templateName: WHATSAPP_TEMPLATE_RSVP,
        bodyParameters: [chapter.name, parsed.data.meetingDate, shareUrl],
      });
      if (result.ok) sent += 1;
      else errors.push(result.error);
    }

    await createNotification(prisma, {
      chapterId,
      title: "RSVP invites sent",
      body: `WhatsApp Cloud API sent ${sent} RSVP invite${sent === 1 ? "" : "s"} for ${parsed.data.meetingDate}.`,
    });

    return NextResponse.json({ sent, attempted: phones.length, errors });
  } catch (error) {
    console.error("Error sending WhatsApp RSVP invites:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
