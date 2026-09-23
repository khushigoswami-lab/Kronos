import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const logoEntrySchema = z.object({
  assetId: z.string(),
  xIn: z.number().finite().min(0).max(13.333),
  yIn: z.number().finite().min(0).max(7.5),
  widthIn: z.number().finite().min(0.1).max(13),
  opacity: z.number().finite().min(0).max(1).nullable(),
});

const themeUpdateSchema = z.object({
  logoAssetId: z.string().nullable().optional(),
  logoXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  logoYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  logoWidthIn: z.number().finite().min(0.1).max(13).nullable().optional(),
  logoOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  logo2AssetId: z.string().nullable().optional(),
  logo2XIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  logo2YIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  logo2WidthIn: z.number().finite().min(0.1).max(13).nullable().optional(),
  logo2Opacity: z.number().finite().min(0).max(1).nullable().optional(),
  logos: z.array(logoEntrySchema).optional(),
  headerAssetId: z.string().nullable().optional(),
  headerHeightIn: z.number().finite().min(0.05).max(4).nullable().optional(),
  headerEnabled: z.boolean().optional(),
  headerOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  footerAssetId: z.string().nullable().optional(),
  footerHeightIn: z.number().finite().min(0.05).max(4).nullable().optional(),
  footerEnabled: z.boolean().optional(),
  footerOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  bgAssetId: z.string().nullable().optional(),
  bgFit: z.enum(["cover", "contain", "fill"]).nullable().optional(),
  bgEnabled: z.boolean().optional(),
  bgOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  gradientEnabled: z.boolean().optional(),
  gradientColor: z.string().max(9).nullable().optional(),
  gradientOpacity: z.number().finite().min(0).max(1).nullable().optional(),
  gradientDir: z.enum(["to_bottom", "to_top", "to_right", "to_left"]).nullable().optional(),
  chapterNameEnabled: z.boolean().optional(),
  chapterName: z.string().max(200).nullable().optional(),
  chapterNameXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  chapterNameYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  chapterNameSizePt: z.number().finite().min(6).max(72).nullable().optional(),
  chapterNameColor: z.string().max(9).nullable().optional(),
  accentLineEnabled: z.boolean().optional(),
  accentLineColor: z.string().max(9).nullable().optional(),
  accentLineThickIn: z.number().finite().min(0.01).max(0.5).nullable().optional(),
  colorPrimary: z.string().max(9).nullable().optional(),
  colorSecondary: z.string().max(9).nullable().optional(),
  colorAccent: z.string().max(9).nullable().optional(),
  colorText: z.string().max(9).nullable().optional(),
  colorBackground: z.string().max(9).nullable().optional(),
  timerEnabled: z.boolean().optional(),
  timerSeconds: z.number().int().min(1).max(600).nullable().optional(),
  timerXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  timerYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  timerSizeIn: z.number().finite().min(0.1).max(6).nullable().optional(),
  timerBgColor: z.string().max(9).nullable().optional(),
  timerTextColor: z.string().max(9).nullable().optional(),
  timerBorderRadius: z.number().finite().min(0).max(1).nullable().optional(),
  timerShape: z.enum(["rect", "circle"]).nullable().optional(),
  timerDirection: z.enum(["down", "up"]).nullable().optional(),
  timerFontFamily: z.string().max(64).nullable().optional(),
  headerText: z.string().max(500).nullable().optional(),
  headerTextColor: z.string().max(9).nullable().optional(),
  headerTextSize: z.number().finite().min(6).max(72).nullable().optional(),
  headerTextBold: z.boolean().optional(),
  headerTextItalic: z.boolean().optional(),
  headerTextXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  headerTextYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
  footerText: z.string().max(500).nullable().optional(),
  footerTextColor: z.string().max(9).nullable().optional(),
  footerTextSize: z.number().finite().min(6).max(72).nullable().optional(),
  footerTextBold: z.boolean().optional(),
  footerTextItalic: z.boolean().optional(),
  footerTextXIn: z.number().finite().min(0).max(13.333).nullable().optional(),
  footerTextYIn: z.number().finite().min(0).max(7.5).nullable().optional(),
});

type LogoEntry = z.infer<typeof logoEntrySchema>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function autoMigrateLogos(theme: Record<string, any>): LogoEntry[] {
  if (Array.isArray(theme.logos) && theme.logos.length > 0) {
    return theme.logos as LogoEntry[];
  }
  const migrated: LogoEntry[] = [];
  if (theme.logoAssetId) {
    migrated.push({
      assetId: theme.logoAssetId,
      xIn: theme.logoXIn ?? 0.5,
      yIn: theme.logoYIn ?? 6.0,
      widthIn: theme.logoWidthIn ?? 1.5,
      opacity: theme.logoOpacity ?? null,
    });
  }
  if (theme.logo2AssetId) {
    migrated.push({
      assetId: theme.logo2AssetId,
      xIn: theme.logo2XIn ?? 2.5,
      yIn: theme.logo2YIn ?? 6.0,
      widthIn: theme.logo2WidthIn ?? 1.5,
      opacity: theme.logo2Opacity ?? null,
    });
  }
  return migrated;
}

// GET /api/chapters/:chapterId/theme
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const theme = await prisma.chapterTheme.findUnique({ where: { chapterId } });
    if (!theme) return NextResponse.json({ data: null });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    console.error("Error fetching chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/chapters/:chapterId/theme  — upsert (partial or full)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = themeUpdateSchema.parse(body);

    const actor = await getSessionUser();

    // Sync logoAssetId/XIn/YIn/WidthIn from logos[0] for PPT backward-compat,
    // or construct logos[] from logoAssetId if logos[] is omitted/empty.
    let logoSync: Record<string, unknown> = {};
    if (parsed.logos && parsed.logos.length > 0) {
      const logo1 = parsed.logos[0];
      logoSync = {
        logoAssetId: logo1.assetId,
        logoXIn: logo1.xIn,
        logoYIn: logo1.yIn,
        logoWidthIn: logo1.widthIn,
        logoOpacity: logo1.opacity,
      };
    } else if (parsed.logoAssetId) {
      logoSync = {
        logos: [
          {
            assetId: parsed.logoAssetId,
            xIn: parsed.logoXIn ?? 0.5,
            yIn: parsed.logoYIn ?? 6.0,
            widthIn: parsed.logoWidthIn ?? 1.5,
            opacity: parsed.logoOpacity ?? null,
          },
        ],
      };
    } else if (parsed.logoAssetId === null && parsed.logos !== undefined) {
      logoSync = {
        logoAssetId: null,
        logoXIn: null,
        logoYIn: null,
        logoWidthIn: null,
        logoOpacity: null,
        logos: [],
      };
    }

    const theme = await prisma.chapterTheme.upsert({
      where: { chapterId },
      create: {
        chapterId,
        ...parsed,
        ...logoSync,
        updatedBy: actor?.id ?? null,
      },
      update: {
        ...parsed,
        ...logoSync,
        updatedBy: actor?.id ?? null,
      },
    });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error updating chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
