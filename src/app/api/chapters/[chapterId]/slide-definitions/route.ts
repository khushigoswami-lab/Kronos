import { initialChapterStats } from '@/lib/stats-change-history';
import { isStatsSlideKey, readStatsJson, StatsConfigError, expectedStatsRevisionSchema } from '@/lib/central-stats-resolver';
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { seedDefaultSlides } from "@/lib/seedRoleDefaults";
import {
  buildNumberingFromCache,
  isDeckNumberingStale,
  parseCachedDeckNumbering,
} from "@/lib/ppt/deck-numbering-from-cache";
import { SLIDE_SECTIONS, SLIDE_TEMPLATE_MAP } from "@/lib/ppt-slides";
import { resolveEditHistory } from "@/lib/slide-manager/resolve-edit-history";
import { z } from "zod";
import { buildCopyIndex, copyDefinitionMetadata } from '@/lib/ppt/copy-follows-original.mjs';

/**
 * R9 / M29 — when a chapter has NO slides yet in the target section, derive
 * the new slide's displayOrder from the canonical block boundary: walk
 * SLIDE_SECTIONS backwards from the target section, pick the largest
 * displayOrder among earlier-canonical-section slides, and return + 1.
 *
 * Falls back to displayOrder = 1 when no prior canonical section has any
 * slides for this chapter (target is the first non-empty section in the
 * canonical sequence — or the chapter is essentially empty).
 *
 * tx is the Prisma transaction client passed in by the caller; this helper
 * is always invoked from inside `prisma.$transaction` so the boundary
 * lookup is consistent with the subsequent shift + insert.
 */
async function computeSectionBoundaryDisplayOrder(
  tx: Prisma.TransactionClient,
  chapterId: string,
  targetSection: string,
): Promise<number> {
  const targetIdx = SLIDE_SECTIONS.indexOf(
    targetSection as (typeof SLIDE_SECTIONS)[number],
  );

  // Orphan target (not in canonical list): place at end of deck. The
  // canonical-block invariant doesn't apply to orphan rows by definition.
  if (targetIdx === -1) {
    const last = await tx.slideDefinition.findFirst({
      where: { chapterId, isArchived: false },
      orderBy: { displayOrder: "desc" },
      select: { displayOrder: true },
    });
    return (last?.displayOrder ?? 0) + 1;
  }

  // Walk earlier canonical sections, newest-first, and grab the max
  // displayOrder of any section that has slides.
  for (let i = targetIdx - 1; i >= 0; i -= 1) {
    const prev = await tx.slideDefinition.findFirst({
      where: { chapterId, section: SLIDE_SECTIONS[i], isArchived: false },
      orderBy: { displayOrder: "desc" },
      select: { displayOrder: true },
    });
    if (prev) return prev.displayOrder + 1;
  }

  // No prior canonical section has any slides: this is the very first row.
  return 1;
}

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const SLIDE_TYPES = ["STATIC", "DATA_DRIVEN", "DESIGNATION", "RULES_BASED"] as const;

const createSlideSchema = z.object({
  expectedRevision: expectedStatsRevisionSchema.optional(),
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
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;

    const { searchParams } = new URL(request.url);
    const slideType = searchParams.get("slideType");
    const section = searchParams.get("section");
    const enabledOnly = searchParams.get("enabledOnly") !== "false";
    const includeArchived = searchParams.get("includeArchived") === "true";

    const where: Record<string, unknown> = { chapterId };
    if (slideType) where.slideType = slideType;
    if (section) where.section = section;
    if (enabledOnly) where.isEnabled = true;
    if (!includeArchived) where.isArchived = false;

    // Lazy-seed: if this chapter has no slide definitions yet, seed defaults
    const count = await prisma.slideDefinition.count({ where: { chapterId } });
    if (count === 0) {
      await seedDefaultSlides(prisma, chapterId);
    }

    const slides = await prisma.slideDefinition.findMany({
      where,
      orderBy: { displayOrder: "asc" },
    });
    const copyDefinitions = await prisma.slideDefinition.findMany({ where: { chapterId } });
    const copyIndex = buildCopyIndex(copyDefinitions);

    // R11 / M34 — gather edit-history candidates for every slide in this
    // chapter. For DESIGNATION rows, the badge takes MAX of (slide,
    // matching RoleSlideMapping, latest ChapterDesignation for the linked
    // role). Two extra round-trips keep the join shape simple — every
    // mapping is keyed by slideKey, every designation by roleDefinitionId.
    const allMappings = await prisma.roleSlideMapping.findMany({
      where: { chapterId },
      select: {
        slideId: true,
        roleDefinitionId: true,
        templateKey: true,
        updatedAt: true,
        updatedBy: true,
      },
    });
    const mappingsBySlideKey = new Map<
      string,
      { roleDefinitionId: string; updatedAt: Date; updatedBy: string | null }
    >();
    for (const m of allMappings) {
      // RoleSlideMapping is unique per (chapterId, slideId), and allMappings
      // is already scoped to this chapter, so one mapping per slide here.
      mappingsBySlideKey.set(m.slideId, {
        roleDefinitionId: m.roleDefinitionId,
        updatedAt: m.updatedAt,
        updatedBy: m.updatedBy,
      });
    }
    // Latest ChapterDesignation per role: simple MAX-by-role pass.
    const allDesignations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
      select: {
        roleDefinitionId: true,
        updatedAt: true,
        updatedBy: true,
      },
      orderBy: { updatedAt: "desc" },
    });
    const designationByRole = new Map<
      string,
      { updatedAt: Date; updatedBy: string | null }
    >();
    for (const d of allDesignations) {
      // findMany above is sorted desc, so first hit wins.
      if (!designationByRole.has(d.roleDefinitionId)) {
        designationByRole.set(d.roleDefinitionId, {
          updatedAt: d.updatedAt,
          updatedBy: d.updatedBy,
        });
      }
    }

    // Resolve User.id → display name in a single batch read.
    const userIds = new Set<string>();
    for (const s of slides) if (s.updatedBy) userIds.add(s.updatedBy);
    for (const m of allMappings) if (m.updatedBy) userIds.add(m.updatedBy);
    for (const d of allDesignations) if (d.updatedBy) userIds.add(d.updatedBy);
    const users =
      userIds.size > 0
        ? await prisma.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
        : [];
    const userNameById = new Map<string, string>();
    for (const u of users) {
      const composed = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
      userNameById.set(u.id, composed || (u.email?.split("@")[0] ?? u.id));
    }

    const slideTypeByKey = new Map(slides.map((s) => [s.slideKey, s.slideType]));

    function nameFor(id: string | null): string | null {
      if (!id) return null;
      return userNameById.get(id) ?? null;
    }

    const templateBySlideKey = new Map(allMappings.map((mapping) => [mapping.slideId, mapping.templateKey]));
    const slidesWithHistory = slides.map((s) => {
      const candidates = [
        { updatedAt: s.updatedAt, updatedBy: nameFor(s.updatedBy) },
      ];
      if (slideTypeByKey.get(s.slideKey) === "DESIGNATION") {
        const mapping = mappingsBySlideKey.get(s.slideKey);
        if (mapping) {
          candidates.push({
            updatedAt: mapping.updatedAt,
            updatedBy: nameFor(mapping.updatedBy),
          });
          const designation = designationByRole.get(mapping.roleDefinitionId);
          if (designation) {
            candidates.push({
              updatedAt: designation.updatedAt,
              updatedBy: nameFor(designation.updatedBy),
            });
          }
        }
      }
      const history = resolveEditHistory(candidates);
      const renderingSource = s.copyOfSlideId ? copyIndex.rootFor(s) : s;
      return {
        ...s,
        ...copyDefinitionMetadata(s, copyDefinitions, copyIndex),
        effectiveTemplateKey: renderingSource ? templateBySlideKey.get(renderingSource.slideKey)?.trim() || renderingSource.templateKey?.trim() || SLIDE_TEMPLATE_MAP[renderingSource.slideKey] || null : null,
        // Strip the raw User.id from the wire — the client only needs the
        // resolved display name. Keeps the response payload tighter and
        // avoids leaking ids that aren't otherwise referenceable from the
        // /slide-manager view.
        updatedBy: history.updatedBy,
        updatedAt: history.updatedAt ?? s.updatedAt.toISOString(),
      };
    });

    // Get unique sections in order
    const sections = [...new Set(slides.map((s) => s.section))];

    // R12-architecture: numbering comes from Chapter.lastDeckNumbering,
    // which is written when an auto-generate job reaches READY. The cached
    // `slideKeys` array is aligned 1:1
    // with the rendered .pptx, so /slide-manager positions are guaranteed
    // to match the deck the admin actually downloaded — no shadow Node-side
    // computation that can drift when the Python renderer changes.
    //
    // Fresh chapters with no regen yet, or slides created/disabled since
    // the last regen, return an empty range from the helper. The UI shows
    // "—" for those rows; admins regen to refresh positions.
    const chapterRow = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { lastDeckNumbering: true },
    });
    const cache = parseCachedDeckNumbering(chapterRow?.lastDeckNumbering);
    const numbering = buildNumberingFromCache(cache);
    // K1.1: after a move (or section move) the cached "Slide N" numbers no
    // longer match the live order. Judge against ALL chapter slides, never the
    // query-filtered list, so section/type/enabled filters can't skew it.
    const liveEnabledDefinitions = [...copyDefinitions]
      .filter((s) => s.isEnabled && !s.isArchived)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((s) => ({ slideKey: s.slideKey, section: s.section }));
    const numberingStale = isDeckNumberingStale(cache, liveEnabledDefinitions);

    return NextResponse.json({
      data: slidesWithHistory,
      sections,
      numbering,
      // Surfaced as a small staleness indicator in /slide-manager; null
      // until the first regen completes.
      numberingGeneratedAt: cache?.generatedAt ?? null,
      numberingSlidesCount: cache?.slidesCount ?? null,
      numberingStale,
    });
  } catch (error) {
    console.error("Error fetching slide definitions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/slide-definitions — add a custom slide
export async function POST(request: NextRequest, { params }: RouteParams) {
  let statsWrite = false;
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;

    const statsRequest = request.clone();
    const body = await request.json().catch(() => { throw new StatsConfigError('BAD_JSON',400); });
    statsWrite = isStatsSlideKey(body?.slideKey ?? '');
    if (statsWrite) await readStatsJson(statsRequest);
    const validated = (statsWrite ? createSlideSchema.strict() : createSlideSchema).parse(body);

    // R11 / M34 — capture the mutating admin so /slide-manager can show
    // "Updated <time> by <name>" on this row going forward.
    // Auto-generate slideKey if not provided
    const slideKey = validated.slideKey || `slide_custom_${Date.now()}`;

    // R9 / M29 — placement is now section-block aware. The shift + insert
    // share archive/restore/clone/reorder's chapter lock and Serializable
    // transaction so placement cannot race a changed live list. Three cases:
    //
    //   (a) Caller passed an explicit displayOrder (e.g. "Insert after
    //       slide X" from the Add Slide dialog) — honour it as-is and
    //       shift the rest of the deck by +1, same as before.
    //
    //   (b) No explicit displayOrder, target section already has slides:
    //       new slide lands at max(same-section displayOrder) + 1, shift
    //       any rows at >= that position by +1.
    //
    //   (c) No explicit displayOrder, target section is empty: walk the
    //       canonical SLIDE_SECTIONS list backwards from the target and
    //       insert just after the last canonical predecessor's last slide.
    //       Default 1 if no predecessor exists.
    const slide = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
      let newDisplayOrder: number;
      if (validated.displayOrder !== undefined) {
        newDisplayOrder = validated.displayOrder;
      } else {
        const lastInSection = await tx.slideDefinition.findFirst({
          where: { chapterId, section: validated.section, isArchived: false },
          orderBy: { displayOrder: "desc" },
          select: { displayOrder: true },
        });
        if (lastInSection) {
          newDisplayOrder = lastInSection.displayOrder + 1;
        } else {
          newDisplayOrder = await computeSectionBoundaryDisplayOrder(
            tx,
            chapterId,
            validated.section,
          );
        }
      }

      // Shift live rows only; archives retain their saved order and row bytes.
      // When
      // appending past the end (newDisplayOrder > current max) this is a
      // no-op — updateMany matches zero rows.
      await tx.slideDefinition.updateMany({
        where: { chapterId, isArchived: false, displayOrder: { gte: newDisplayOrder } },
        data: { displayOrder: { increment: 1 } },
      });

      if (isStatsSlideKey(slideKey) && !(await authorizeChapterAction(await auth(),chapterId,'ppt.edit')).ok) throw new StatsConfigError('FORBIDDEN',403);
      return initialChapterStats(tx, { slideKey, config: validated.config ?? {}, expectedRevision: validated.expectedRevision,
        actorRef: authorization.actor.userId, create: revision => tx.slideDefinition.create({
        data: {
          chapterId,
          slideKey,
          label: validated.label,
          slideType: validated.slideType,
          section: validated.section,
          templateKey: validated.templateKey,
          displayOrder: newDisplayOrder,
          isEnabled: validated.isEnabled ?? true,
          isCustom: true,
          config: validated.config ?? ({} as Record<string, unknown>),
          ...(revision > 0 ? { statsConfigVersion: revision } : {}),
          updatedBy: authorization.actor.userId,
        },
      }) });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return NextResponse.json({ data: slide }, { status: 201 });
  } catch (error) {
    if (error instanceof StatsConfigError) return NextResponse.json({ code: error.code, error: error.code }, { status: error.status });
    if ((error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.code))))) ||
        // Prisma 5 can surface native PostgreSQL deadlocks as connector errors.
        (error instanceof Prisma.PrismaClientUnknownRequestError && /PostgresError \{ code: "(?:40001|40P01)"/.test(error.message))) {
      return NextResponse.json({ code: 'SLIDE_CREATE_CONFLICT', error: 'Slides changed during creation. Keep your draft, reload slides and retry.' }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ code: 'SLIDE_KEY_CONFLICT', error: 'A slide with this key already exists, including Deleted slides. Restore it or choose a different key.' }, { status: 409 });
    }
    if (error instanceof z.ZodError) {
      if (statsWrite) return NextResponse.json({ code: 'STATS_CONFIG_INVALID', error: 'Invalid stats configuration' }, { status: 422 });
      return NextResponse.json({ error: "Validation error", details: error.flatten() }, { status: 400 });
    }
    console.error("Error creating slide definition:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
