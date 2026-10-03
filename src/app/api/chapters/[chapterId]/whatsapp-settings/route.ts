import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { isWhatsAppCloudEnabled } from "@/lib/whatsapp/cloud-api";
import { encryptWhatsAppToken } from "@/lib/whatsapp/credentials";

type RouteParams = { params: Promise<{ chapterId: string }> };

const patchSchema = z.object({
  phoneNumberId: z.string().min(1).optional(),
  accessToken: z.string().min(1).optional(),
  clear: z.boolean().optional(),
});

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const access = await authorizeChapterAction(session, chapterId, "credentials.read");
    if (!access.ok) return access.response;

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: {
        whatsappPhoneNumberId: true,
        whatsappTokenCiphertext: true,
      },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const tokenConfigured = !!chapter.whatsappTokenCiphertext;
    return NextResponse.json({
      data: {
        cloudEnabled: isWhatsAppCloudEnabled(),
        phoneNumberId: chapter.whatsappPhoneNumberId,
        tokenConfigured,
        tokenMasked: tokenConfigured ? "••••••••" : null,
      },
    });
  } catch (error) {
    console.error("Error fetching WhatsApp settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const access = await authorizeChapterAction(session, chapterId, "settings.manage");
    if (!access.ok) return access.response;

    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    if (parsed.data.clear) {
      await prisma.chapter.update({
        where: { id: chapterId },
        data: {
          whatsappPhoneNumberId: null,
          whatsappTokenCiphertext: null,
          whatsappTokenIv: null,
        },
      });
      return NextResponse.json({ data: { cleared: true } });
    }

    const data: {
      whatsappPhoneNumberId?: string;
      whatsappTokenCiphertext?: string;
      whatsappTokenIv?: string;
    } = {};
    if (parsed.data.phoneNumberId) {
      data.whatsappPhoneNumberId = parsed.data.phoneNumberId;
    }
    if (parsed.data.accessToken) {
      const encrypted = encryptWhatsAppToken(parsed.data.accessToken);
      data.whatsappTokenCiphertext = encrypted.ciphertext;
      data.whatsappTokenIv = encrypted.iv;
    }

    await prisma.chapter.update({
      where: { id: chapterId },
      data,
    });

    return NextResponse.json({ data: { saved: true } });
  } catch (error) {
    console.error("Error saving WhatsApp settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
