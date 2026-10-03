import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { parseCalendarDate } from "@/lib/dates/calendar-date";
import { createNotification } from "@/lib/notifications/create-notification";
import {
  sendWhatsAppTextMessage,
  normalizeWhatsAppTo,
} from "@/lib/whatsapp/cloud-api";
import { resolveWhatsAppCredentials } from "@/lib/whatsapp/credentials";
import { hasDesignation, ROLE_SLUGS } from "@/lib/authorization";

type RouteParams = { params: Promise<{ chapterId: string }> };

const bodySchema = z.object({
  memberId: z.string().min(1),
  notificationType: z.enum(["ABSENCE_2", "ABSENCE_3", "SUBSTITUTE_ARRANGED"]),
  message: z.string().min(1),
  meetingDate: z.string().refine((value) => parseCalendarDate(value) !== null, "Invalid calendar date (YYYY-MM-DD)"),
});

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isSuperAdmin = session.user.role === "SUPER_ADMIN";
    const isChapterAdmin =
      session.user.role === "CHAPTER_ADMIN" && session.user.chapterId === chapterId;
    const userDesignations = session.user.designations ?? [];
    const isAttendanceCoord =
      session.user.chapterId === chapterId &&
      (userDesignations.some((d) => (ROLE_SLUGS.ATTENDANCE as readonly string[]).includes(d)) ||
        (await hasDesignation(session.user, chapterId, ROLE_SLUGS.ATTENDANCE)));

    if (!isSuperAdmin && !isChapterAdmin && !isAttendanceCoord) {
      return NextResponse.json(
        { error: "Forbidden: Attendance Coordinator, Chapter Admin, or Super Admin only" },
        { status: 403 }
      );
    }

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed", details: parsed.error.issues }, { status: 400 });
    }

    const { memberId, notificationType, message, meetingDate } = parsed.data;

    const [chapter, member] = await Promise.all([
      prisma.chapter.findUnique({
        where: { id: chapterId },
        select: {
          name: true,
          slug: true,
          whatsappPhoneNumberId: true,
          whatsappTokenCiphertext: true,
          whatsappTokenIv: true,
        },
      }),
      prisma.member.findUnique({
        where: { id: memberId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          chapterId: true,
        },
      }),
    ]);

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    if (!member || member.chapterId !== chapterId) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const rawPhone = member.phone ?? "";
    const cleanPhone = normalizeWhatsAppTo(rawPhone);
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;

    if (!cleanPhone) {
      return NextResponse.json(
        { error: "Member has no phone number on record", fallback: "wa.me", waUrl },
        { status: 400 }
      );
    }

    const credentials = await resolveWhatsAppCredentials(chapter);
    if (!credentials) {
      // Cloud API not configured on chapter, return WhatsApp Web/Deep Link fallback
      return NextResponse.json({
        ok: false,
        fallback: "wa.me",
        waUrl,
        message: "WhatsApp Cloud API is not configured. Opening WhatsApp directly.",
      });
    }

    const result = await sendWhatsAppTextMessage({
      credentials,
      to: cleanPhone,
      text: message,
    });

    if (!result.ok) {
      return NextResponse.json({
        ok: false,
        fallback: "wa.me",
        waUrl,
        error: result.error,
      });
    }

    // Create an in-app audit record
    await createNotification(prisma, {
      chapterId,
      title: `WhatsApp Attendance Notice Sent (${notificationType})`,
      body: `Notice sent to ${member.firstName} ${member.lastName} for meeting date ${meetingDate}.`,
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      messageId: result.messageId,
      waUrl,
    });
  } catch (error) {
    console.error("Attendance notice send error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
