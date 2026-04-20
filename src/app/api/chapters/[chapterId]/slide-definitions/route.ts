import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { seedDefaultSlides } from "@/lib/seedRoleDefaults";
import { fetchSlideNumbering } from "@/lib/ppt/slide-numbering";
import { z } from "zod";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const SLIDE_TYPES = ["STATIC", "DATA_DRIVEN", "DESIGNATION", "RULES_BASED"] as const;

const createSlideSchema = z.object({
  slideKey: z.string().min(1).max(100).optional(), // auto-generated if not provided
  label: z.string().min(1).max(200),
  slideType: z.enum(SLIDE_TYPES),
  section: z.string().min(1).max(100),
  templateKey: z.string().min(1).max(100),
  displayOrder: z.number().int().optional(),
  isEnabled: z.boolean().optional(),
  config: z.any().optional(),
});

// GET /api/chapters/:chapterId/slide-definitions
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const slideType = searchParams.get("slideType");
    const section = searchParams.get("section");
    const enabledOnly = searchParams.get("enabledOnly") !== "false";

    const where: Record<string, unknown> = { chapterId };
    if (slideType) where.slideType = slideType;
    if (section) where.section = section;
    if (enabledOnly) where.isEnabled = true;

    // Lazy-seed: if this chapter has no slide definitions yet, seed defaults
    const count = await prisma.slideDefinition.count({ where: { chapterId } });
    if (count === 0) {
      await seedDefaultSlides(prisma, chapterId);
    }

    const slides = await prisma.slideDefinition.findMany({
      where,
      orderBy: { displayOrder: "asc" },
    });

    // Get unique sections in order
    const sections = [...new Set(slides.map((s) => s.section))];

    // Compute rendered-slide numbering against the full (unfiltered) list so
    // positions reflect the final deck — not the currently filtered view.
    // A separate read is necessary when filters are active; in the common
    // unfiltered case we reuse `slides`.
    const hasFilters = Boolean(slideType || section) || enabledOnly;
    const allForNumbering = hasFilters
      ? await prisma.slideDefinition.findMany({
          where: { chapterId },
          orderBy: { displayOrder: "asc" },
          select: { slideKey: true, slideType: true, templateKey: true, isEnabled: true },
        })
      : slides;
    const numbering = await fetchSlideNumbering(chapterId, allForNumbering);

    return NextResponse.json({ data: slides, sections, numbering });
  } catch (error) {
    console.error("Error fetching slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/slide-definitions — add a custom slide
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const validated = createSlideSchema.parse(body);

    // Auto-generate slideKey if not provided
    const slideKey = validated.slideKey || `slide_custom_${Date.now()}`;

    // Auto-assign displayOrder if not provided: insert after the last slide or at specified position
    let displayOrder = validated.displayOrder;
    if (displayOrder === undefined) {
      const last = await prisma.slideDefinition.findFirst({
        where: { chapterId },
        orderBy: { displayOrder: "desc" },
        select: { displayOrder: true },
      });
      displayOrder = (last?.displayOrder ?? 0) + 1;
    } else {
      // Shift existing slides down to make room
      await prisma.slideDefinition.updateMany({
        where: { chapterId, displayOrder: { gte: displayOrder } },
        data: { displayOrder: { increment: 1 } },
      });
    }

    const slide = await prisma.slideDefinition.create({
      data: {
        chapterId,
        slideKey,
        label: validated.label,
        slideType: validated.slideType,
        section: validated.section,
        templateKey: validated.templateKey,
        displayOrder,
        isEnabled: validated.isEnabled ?? true,
        isCustom: true,
        config: validated.config ?? {} as Record<string, unknown>,
      },
    });

    return NextResponse.json({ data: slide }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error creating slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
