import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { classifyPublicChapterBrandingAssets } from "@/lib/ppt/public-layout-classifier";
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

class ThemeAssetNotFoundError extends Error {}

function stringAssetId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function assetIdsForTheme(theme: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  for (const field of [
    "logoAssetId",
    "logo2AssetId",
    "headerAssetId",
    "footerAssetId",
    "bgAssetId",
  ]) {
    const id = stringAssetId(theme[field]);
    if (id) ids.add(id);
  }
  for (const logo of autoMigrateLogos(theme)) {
    ids.add(logo.assetId);
  }
  return [...ids];
}

function legacyLogoSync(
  parsed: z.infer<typeof themeUpdateSchema>,
  current: Record<string, unknown> | null,
): Record<string, unknown> {
  // An explicitly supplied scalar primary wins over logos[0]. If the scalar
  // is omitted, retain the old editor behaviour where a non-empty logos[]
  // updates the legacy scalar fields from its first entry.
  if (parsed.logoAssetId !== undefined && parsed.logoAssetId !== null) {
    if (parsed.logos !== undefined) {
      return {
        logoAssetId: parsed.logoAssetId,
        logoXIn: parsed.logoXIn ?? current?.logoXIn ?? 0.5,
        logoYIn: parsed.logoYIn ?? current?.logoYIn ?? 6.0,
        logoWidthIn: parsed.logoWidthIn ?? current?.logoWidthIn ?? 1.5,
        logoOpacity: parsed.logoOpacity ?? current?.logoOpacity ?? null,
      };
    }
    return {
      logos: [{
        assetId: parsed.logoAssetId,
        xIn: parsed.logoXIn ?? 0.5,
        yIn: parsed.logoYIn ?? 6.0,
        widthIn: parsed.logoWidthIn ?? 1.5,
        opacity: parsed.logoOpacity ?? null,
      }],
    };
  }

  if (parsed.logos && parsed.logos.length > 0) {
    const logo = parsed.logos[0];
    return {
      logoAssetId: logo.assetId,
      logoXIn: logo.xIn,
      logoYIn: logo.yIn,
      logoWidthIn: logo.widthIn,
      logoOpacity: logo.opacity,
    };
  }

  if (parsed.logoAssetId === null && parsed.logos !== undefined) {
    return {
      logoAssetId: null,
      logoXIn: null,
      logoYIn: null,
      logoWidthIn: null,
      logoOpacity: null,
      logos: [],
    };
  }

  return {};
}

function publicLogoAssetId(
  chapterId: string,
  theme: Record<string, unknown>,
  assets: Array<{
    id: string;
    chapterId: string;
    filename: string;
    sha256: string;
    publishingScope: "PRIVATE_PPT" | "PUBLIC_CHAPTER_BRANDING" | "PUBLIC_APPROVED_MEDIA";
  }>,
): string | null {
  const classified = classifyPublicChapterBrandingAssets([
    {
      chapterId,
      logoAssetId: stringAssetId(theme.logoAssetId),
      logos: theme.logos,
    },
  ], assets);
  if (classified.unresolved.length > 0) throw new ThemeAssetNotFoundError();
  return classified.references[0]?.assetId ?? null;
}

// GET /api/chapters/:chapterId/theme
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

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
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const parsed = themeUpdateSchema.parse(body);
    const theme = await prisma.$transaction(async (tx) => {
      const current = await tx.chapterTheme.findUnique({ where: { chapterId } });
      const currentRecord = current as unknown as Record<string, unknown> | null;
      const logoSync = legacyLogoSync(parsed, currentRecord);
      const prospective = {
        ...(currentRecord ?? {}),
        ...parsed,
        ...logoSync,
      } as Record<string, unknown>;
      const assetIds = assetIdsForTheme(prospective);
      const assets = assetIds.length === 0
        ? []
        : await tx.layoutAsset.findMany({
            where: { chapterId, id: { in: assetIds } },
            select: {
              id: true,
              chapterId: true,
              filename: true,
              sha256: true,
              publishingScope: true,
            },
          });
      if (assets.length !== assetIds.length) throw new ThemeAssetNotFoundError();
      const publicAssetId = publicLogoAssetId(chapterId, prospective, assets);

      const saved = await tx.chapterTheme.upsert({
        where: { chapterId },
        create: {
          chapterId,
          ...parsed,
          ...logoSync,
          updatedBy: authorization.actor.userId,
        },
        update: {
          ...parsed,
          ...logoSync,
          updatedBy: authorization.actor.userId,
        },
      });
      if (publicAssetId) {
        await tx.layoutAsset.updateMany({
          where: { id: publicAssetId, chapterId, publishingScope: "PRIVATE_PPT" },
          data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
        });
      }
      return saved;
    });

    return NextResponse.json({ data: { ...theme, logos: autoMigrateLogos(theme) } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    if (error instanceof ThemeAssetNotFoundError) {
      return NextResponse.json({ error: "Theme asset not found" }, { status: 404 });
    }
    console.error("Error updating chapter theme:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
