import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDeployedBuildVersion } from "@/lib/deployed-build-version";

import {
  applyGeneratedSlideDefinitionConfig,
  buildChapterGeneratedSlides,
} from "@/lib/ppt/build-chapter-generated-slides";
import { getPlatformCentralStats, StatsConfigError, isStatsSlideKey, statsCardsWarning } from "@/lib/central-stats";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";
import {
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "@/lib/ppt/bundle";
import { authorizePptChapterAction } from "@/lib/ppt/jobs/authorization";
import { getPptJob, PptJobHttpError, PptJobTimeoutError, submitPptJob } from "@/lib/ppt/jobs/client";
import { createPptJobFingerprint } from "@/lib/ppt/jobs/fingerprint";
import { addPublicPptJobUrls, type PptJobWarning } from "@/lib/ppt/jobs/types";
import { cacheDeckNumberingIfNewer, recordDeckNumberingDefinitions, rejectDeckNumberingSelection, reserveDeckNumberingSelection } from "@/lib/ppt/jobs/numbering";
import { collectSkipSafeAttachments, stablePublicSlideKey } from "@/lib/ppt/jobs/attachments";
import { slideWarning } from "@/lib/ppt/jobs/warnings";
import { applySlideStyleOverrides } from "@/lib/ppt/slide-style-overrides";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import { isEmptyDesignationSlide } from "@/lib/ppt/generators/designation-core.mjs";
import { SAMPLE_FILENAME_PREFIX } from "@/lib/ppt/generators/sample-placeholders.mjs";
import {
  slideHasMissingRequiredAsset,
  isInterleaveOnlySlide,
} from "@/lib/ppt/slide-asset-check";
import { deriveCloneTitle, looksLikeClone } from "@/lib/ppt/clone-title-helper";
import { applyCopiesFollowOriginal, buildCopyIndex, buildSlideCopies, copyDeckAllowed, includeCopySlideOrder } from '@/lib/ppt/copy-follows-original.mjs';
import {
  buildZipDownloadFilename,
  DeckCutoffInputError,
  resolveDeckCutoff,
  type DeckCutoff,
} from "./cutoff";
import { applyAutoGeneratePayloadVisibility } from "./enabled-definitions";
import { z } from "zod";
import { PPT_DECK_TYPES, slideIdsForDeckType } from "@/lib/ppt/deck-type";
import { resolveDeckSlideOrder } from "@/lib/ppt/apply-ppt-sequence";
import {
  expandLinkedLayoutKeys,
  resolveChapterSlideLayouts,
  injectChapterLayouts,
  runtimeEffectiveTemplateKey,
} from "@/lib/ppt/chapter-layout-injection";
import { buildLayoutAssetDimensions } from "@/lib/ppt/layout-asset-lookup";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { MeetingDay } from "@prisma/client";
import { markAutoGenerateStep } from "@/lib/ppt/auto-generate-step";
import { formatWelcomeSlideDate } from "@/lib/ppt/welcome-date";
import {
  attachChapterThemeToPayload,
  buildChapterThemePayload,
  ChapterThemePresetNotFoundError,
  resolveEffectiveChapterTheme,
  type EffectiveChapterTheme,
} from "@/lib/ppt/chapter-theme-payload";

const autoGenerateRequestSchema = z.object({
  deckType: z.enum(PPT_DECK_TYPES).optional(),
  // string = that saved deck; undefined = the chapter default deck (if any);
  // null = no saved deck (all enabled slides in display order).
  sequenceId: z.string().uuid().nullable().optional(),
  // Render with this named theme preset (in memory, nothing is saved) instead of the active theme.
  themePresetId: z.string().uuid().optional(),
  // Sample deck: fill empty role slides with fake holders. Nothing is saved, and the slide numbers are not touched.
  sample: z.boolean().optional(),
}).passthrough();

export const runtime = "nodejs";
export const maxDuration = 300;
// Deliver the admitted job pointer promptly even if the repair status is slow.
const NUMBERING_REPAIR_TIMEOUT_MS = 2000;

/** Fetch cutoff configuration for the caller's authorized chapter. */
type ChapterWithCutoff = {
  id: string;
  name: string;
  slug: string;
  meetingDay: MeetingDay;
  timezone: string;
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
  pptLayoutOption?: any;
  activeLayoutSnapshot?: any;
  activeMasterLayoutId?: string | null;
  isReferenceChapter: boolean;
};

async function getChapterById(chapterId: string): Promise<ChapterWithCutoff | null> {
  return prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      name: true,
      slug: true,
      meetingDay: true,
      timezone: true,
      slipCutoffDayOffset: true,
      slipCutoffTimeOfDay: true,
      pptLayoutOption: true,
      activeLayoutSnapshot: true,
      activeMasterLayoutId: true,
      isReferenceChapter: true,
    },
  });
}

function errorResponse(
  error: string,
  status: number,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json({ error }, { status, headers });
}

function jobSubmissionErrorResponse(error: unknown): NextResponse {
  if (error instanceof PptJobTimeoutError) {
    // The job may still have been accepted; an identical retry attaches to it by fingerprint.
    return errorResponse("PPT service timed out", 504);
  }
  if (error instanceof PptJobHttpError) {
    if (error.status === 400) {
      return errorResponse("PPT job request was rejected", 400);
    }
    if (error.status === 429) {
      const headers = error.retryAfter === null
        ? undefined
        : { "Retry-After": String(error.retryAfter) };
      return errorResponse("PPT generation queue is full", 429, headers);
    }
    if (error.status === 507) {
      return errorResponse("PPT job storage is unavailable", 507);
    }
  }
  return errorResponse("PPT service unavailable", 502);
}

function applyInterleaveSuppression(
  payload: { enabled: Record<string, boolean> },
  definitions: Array<{ slideKey: string; templateKey: string | null }>,
): void {
  for (const definition of definitions) {
    if (isInterleaveOnlySlide(definition.slideKey, definition.templateKey)) {
      payload.enabled[definition.slideKey] = false;
    }
  }
}

/** Shared member select shape used by both GET and POST */
const MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  bniTotalMonths: true,
  profile: {
    select: {
      memberPhotoUrl: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
      companyLogoUrl: true,
      companyName: true,
      presentingCategory: true,
      bniCategory: true,
      productServiceVideo: true,
      productPhotos: true,
      displayFirstName: true,
      displayLastName: true,
    },
  },
} as const;

// GET /api/ppt/auto-generate — preview what will be auto-filled
export async function GET(request: NextRequest) {
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    if (!session?.user) return errorResponse("Unauthorized", 401);

    const requestedChapterId =
      request.nextUrl.searchParams.get("chapterId")?.trim() || null;
    const authorization = await authorizePptChapterAction(
      session,
      requestedChapterId,
      "ppt.read",
    );
    if (!authorization.ok) {
      return errorResponse(authorization.error, authorization.status);
    }
    const chapterId = authorization.chapterId;

    const members = await prisma.member.findMany({
      where: { status: "ACTIVE", chapterId },
      select: MEMBER_SELECT,
      orderBy: [{ firstName: "asc" }],
    });

    // Fetch designations with role definitions — match by member ID, not name
    const designations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
      include: {
        member: { select: { id: true, firstName: true, lastName: true, company: true } },
        roleDefinition: {
          select: { name: true, slug: true, displayOrder: true },
        },
      },
      orderBy: [{ roleDefinition: { displayOrder: "asc" } }, { isPrimary: "desc" }, { order: "asc" }],
    });

    // Build byRole from designations using member ID for reliable matching
    const membersById = new Map(members.map((m) => [m.id, m]));
    const byRole: Record<string, typeof members> = {};
    for (const d of designations) {
      const roleName = d.roleDefinition.name;
      if (!byRole[roleName]) byRole[roleName] = [];
      const member = membersById.get(d.member.id);
      if (member) byRole[roleName].push(member);
    }

    // Build roleSlideMap dynamically from DB
    const roleDefs = await prisma.roleDefinition.findMany({
      where: { chapterId, isActive: true },
      include: { slideMappings: { orderBy: { displayOrder: "asc" } } },
      orderBy: { displayOrder: "asc" },
    });
    const roleSlideMap: Record<string, string[]> = {};
    for (const rd of roleDefs) {
      if (rd.slideMappings.length > 0) {
        roleSlideMap[rd.name] = rd.slideMappings.map((sm) => sm.slideId);
      }
    }

    // Get latest scores for champions (authorized chapter only)
    const latestMonth = await prisma.monthlyScore.findFirst({
      where: { chapterId },
      orderBy: { month: "desc" },
      select: { month: true },
    });

    let champions: {
      category: string;
      name: string;
      value: string;
      memberId: string;
    }[] = [];

    if (latestMonth) {
      const scores = await prisma.monthlyScore.findMany({
        where: { month: latestMonth.month, chapterId },
        include: { member: { select: { firstName: true, lastName: true } } },
        orderBy: { totalScore: "desc" },
      });

      if (scores.length > 0) {
        const top = scores[0];
        champions.push({
          category: "Highest Score",
          name: `${top.member.firstName} ${top.member.lastName}`,
          value: `${top.totalScore} pts`,
          memberId: top.memberId,
        });

        const topRef = [...scores].sort((a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek))[0];
        if (topRef && Number(topRef.referralsPerWeek) > 0) {
          champions.push({
            category: "Most Referrals",
            name: `${topRef.member.firstName} ${topRef.member.lastName}`,
            value: `${Number(topRef.referralsPerWeek).toFixed(1)}/week`,
            memberId: topRef.memberId,
          });
        }

        const topVis = [...scores].sort((a, b) => b.visitorCount - a.visitorCount)[0];
        if (topVis && topVis.visitorCount > 0) {
          champions.push({
            category: "Most Visitors",
            name: `${topVis.member.firstName} ${topVis.member.lastName}`,
            value: `${topVis.visitorCount} visitors`,
            memberId: topVis.memberId,
          });
        }

        const topAtt = [...scores].sort((a, b) => Number(b.attendanceRate) - Number(a.attendanceRate))[0];
        if (topAtt && Number(topAtt.attendanceRate) > 0) {
          champions.push({
            category: "Best Attendance",
            name: `${topAtt.member.firstName} ${topAtt.member.lastName}`,
            value: `${(Number(topAtt.attendanceRate) * 100).toFixed(0)}%`,
            memberId: topAtt.memberId,
          });
        }
      }
    }

    // Green smiley members — GREEN in all 3 previous months
    const greenMembers = await (async () => {
      const recentMonths = await prisma.monthlyScore.findMany({
        where: { chapterId },
        select: { month: true },
        distinct: ["month"],
        orderBy: { month: "desc" },
        take: 3,
      });
      if (recentMonths.length < 3) return [];
      const monthList = recentMonths.map((m) => m.month);

      const greenScores = await prisma.monthlyScore.findMany({
        where: { month: { in: monthList }, colorStatus: "GREEN", chapterId },
        select: { memberId: true, totalScore: true, month: true,
                  member: { select: { firstName: true, lastName: true } } },
      });
      const countByMember = new Map<string, { count: number; totalScore: number; member: { firstName: string; lastName: string } }>();
      for (const s of greenScores) {
        const entry = countByMember.get(s.memberId) || { count: 0, totalScore: 0, member: s.member };
        entry.count++;
        entry.totalScore = Math.max(entry.totalScore, s.totalScore);
        countByMember.set(s.memberId, entry);
      }
      return [...countByMember.entries()]
        .filter(([, v]) => v.count === 3)
        .sort((a, b) => b[1].totalScore - a[1].totalScore)
        .map(([memberId, v]) => ({ memberId, totalScore: v.totalScore, member: v.member }));
    })();

    // Re-order members by published seating if available. Aligned with the deck
    // generator (resolveWeeklyMembers): unseated ACTIVE members are intentionally
    // excluded so the GET response mirrors what the deck will render. Falls back
    // to all-active if no SeatingOrder is published.
    const seatingMembers = await loadPublishedSeatingMembers(chapterId);
    const orderedMembers = seatingMembers ?? members;
    const unmatchedSeats: string[] = []; // kept in response shape for API compat

    return NextResponse.json({
      members: orderedMembers,
      byRole,
      champions,
      greenMembers: greenMembers.map((s) => ({
        name: `${s.member.firstName} ${s.member.lastName}`,
        score: s.totalScore,
      })),
      latestMonth: latestMonth?.month ?? null,
      roleSlideMap,
      seatingOrder: seatingMembers !== null,
      unmatchedSeats,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

// POST /api/ppt/auto-generate — build slide data and generate PPT
export async function POST(request: NextRequest) {
  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    if (!session?.user) return errorResponse("Unauthorized", 401);
    markAutoGenerateStep("auth");

    const body = await request.json();
    markAutoGenerateStep("body-parsed");
    const parsedBody = autoGenerateRequestSchema.safeParse(body);
    if (!parsedBody.success) {
      return errorResponse("Invalid deckType", 400);
    }
    const sample = parsedBody.data.sample === true;
    const deckSlideIds = slideIdsForDeckType(
      parsedBody.data.deckType ?? "DEFAULT_MEETING_SEQUENCE",
    );
    const requestedChapterId =
      typeof body.chapterId === "string" && body.chapterId.trim()
        ? body.chapterId.trim()
        : null;
    const authorization = await authorizePptChapterAction(
      session,
      requestedChapterId,
      "ppt.generate",
    );
    if (!authorization.ok) {
      return errorResponse(authorization.error, authorization.status);
    }
    const chapterId = authorization.chapterId;
    markAutoGenerateStep("authorized", { chapterId });
    const chapter = await getChapterById(chapterId);
    if (!chapter) return errorResponse("No chapter context", 400);
    markAutoGenerateStep("chapter-loaded", { slug: chapter.slug });

    // The theme this deck renders with: the requested preset (in memory) or the active theme.
    // An unknown / foreign preset is rejected before any slide data is built.
    let effectiveTheme: EffectiveChapterTheme;
    try {
      effectiveTheme = await resolveEffectiveChapterTheme(
        prisma,
        chapterId,
        parsedBody.data.themePresetId,
      );
    } catch (err) {
      if (err instanceof ChapterThemePresetNotFoundError) {
        return errorResponse("Theme preset not found", 404);
      }
      throw err;
    }

    // R14 MR-C: derive the slip-cutoff timestamp from `body.meetingDate` and
    // the chapter's cutoff config. `undefined` means "no filter" (legacy
    // behavior; happens when a caller omits meetingDate). An unparseable
    // meeting date surfaces as a 400 rather than generating with no filter.
    //
    // T2 (R&T lock): once the lock job for that meeting has completed with proof
    // of its PALMS + Slips Audit imports, the cutoff is the moment the lock
    // completed instead of the computed slip cutoff (see resolveDeckCutoff).
    // Only an input error is a 400; a failing lock lookup is a 500 so a deck is
    // never silently built on the wrong cutoff.
    let deckCutoff: DeckCutoff;
    try {
      deckCutoff = await resolveDeckCutoff(body, chapter, prisma);
    } catch (err) {
      if (err instanceof DeckCutoffInputError) {
        return errorResponse(err.message, 400);
      }
      throw err;
    }
    const cutoff = deckCutoff.cutoff;
    const reportCutoff = cutoff?.toISOString();
    if (cutoff) {
      console.info("[ppt] applying slip-cutoff filter", {
        meetingDate: body.meetingDate,
        cutoff: cutoff.toISOString(),
        source: deckCutoff.source,
        ...(deckCutoff.source === "RT_LOCK"
          ? {
              lockJobId: deckCutoff.lockJobId,
              computedCutoff: deckCutoff.computedCutoff.toISOString(),
            }
          : {}),
      });
    }

    markAutoGenerateStep("chapter-data-start");
    const { slides, warnings: generatedWarnings } = await (sample
      ? buildChapterGeneratedSlides(chapterId, body, cutoff, { samplePlaceholders: true })
      : buildChapterGeneratedSlides(chapterId, body, cutoff));
    const generationWarnings: PptJobWarning[] = [...generatedWarnings];
    markAutoGenerateStep("chapter-data-done", { slideKeys: Object.keys(slides).length });

    // 3.5. Per-slide content from SlideDefinition.config — set via the slide-manager
    //      "Edit Content" panel. Merges on top of generator output so user-saved
    //      values (e.g. National Anthem video_path, Code of Ethics body) win over
    //      empty defaults. body.slides (step 4) still overrides everything.
    //
    //      Important: DO NOT resolve /uploads paths yet. prepareExternalPptxPayload
    //      below needs to see the /uploads/ prefix to identify external-pptx
    //      slides; resolveAssetPathsDeep runs after that, just before forwarding.
    const slideDefsWithContent = await prisma.slideDefinition.findMany({
      // A disabled original still supplies an enabled copy. Copies never own content.
      where: { chapterId, copyOfSlideId: null, isArchived: false },
      select: { slideKey: true, config: true, statsConfigVersion: true },
    });
    markAutoGenerateStep("slideDefs-content", {
      count: slideDefsWithContent.length,
    });

    // User-saved slide order from the slide-manager "Reorder" UI. We fetch ALL
    // slides (not just enabled) so the Python side has a stable full-catalog
    // order — `enabled` filters out disabled ones later.
    //
    // Also pull the fields Python needs to render user-created custom slides
    // (which are NOT in meeting_config.MEETING_SLIDES). `isCustom=true` is set
    // by the POST /slide-definitions handler and by the clone endpoint.
    const allSlideDefs = await prisma.slideDefinition.findMany({
      where: { chapterId },
      orderBy: { displayOrder: "asc" },
      select: {
        id: true,
        chapterId: true,
        copyOfSlideId: true,
        slideKey: true,
        templateKey: true,
        label: true,
        section: true,
        isCustom: true,
        isEnabled: true,
        isArchived: true,
        displayOrder: true,
        createdAt: true,
        config: true,
        masterLayoutId: true,
        appliedLayoutSnapshot: true,
      },
    });
    markAutoGenerateStep("slideDefs-all", { count: allSlideDefs.length });
    const copyIndex = buildCopyIndex(allSlideDefs);
    const slideCopies = buildSlideCopies(allSlideDefs, copyIndex);
    let slideOrder = allSlideDefs.map((d) => d.slideKey);
    let sequenceKeySet: Set<string> | null = null;
    const requestedSequenceId = parsedBody.data.sequenceId;
    // K1.1 (Fix C): the deck follows the live Slide Manager order
    // (SlideDefinition.displayOrder) unless the caller explicitly names one of
    // this chapter's saved decks. Omitted or `null` sequenceId never falls back
    // to the chapter's default saved deck; Welcome/Intro keep their
    // section-based slide sets.
    if (typeof requestedSequenceId === "string") {
      const sequence = await prisma.pptSequence.findFirst({
        where: { id: requestedSequenceId, chapterId },
        select: { orderedSlideDefinitionIds: true, deckType: true, updatedAt: true },
      });
      if (!sequence) {
        return errorResponse("Sequence not found", 404);
      }
      const orderedIds = Array.isArray(sequence.orderedSlideDefinitionIds)
        ? (sequence.orderedSlideDefinitionIds as string[])
        : [];
      slideOrder = resolveDeckSlideOrder(orderedIds, allSlideDefs, sequence.updatedAt);
      sequenceKeySet = new Set(slideOrder);
    }

    // Custom slides (created via slide-manager UI) aren't in MEETING_SLIDES
    // on the Python side, so ppt-service wouldn't iterate over them without
    // this hint. Pass enough metadata for Python to synthesise a slide_def.
    // `fields` is intentionally a generic superset so the common templates
    // (image_slide, title_only, big_value, text_content) can pull what they
    // need from slide_data. See meeting_config.py for the full field schema.
    const customSlideDefs = allSlideDefs
      .filter((d) => d.isCustom && !d.copyOfSlideId)
      .map((d) => {
        // M19 / R11 M33: Strip trailing " (Copy)" the clone API appends so the
        // rendered title matches the original slide's title rather than the
        // in-UI label. R11 M33 narrowed this: ONLY fire for labels that look
        // like clones (i.e. end in "(Copy)"). For fresh custom slides whose
        // label is just a UI-row description (e.g. "Just a slide"), pass an
        // empty default so the renderer falls through to its empty-title
        // default rather than leaking the row label into the deck title.
        // See src/lib/ppt/clone-title-helper.ts for the load-bearing transform.
        const titleDefault = d.templateKey === "external_pptx"
          ? d.label
          : (looksLikeClone(d.label) ? deriveCloneTitle(d.label) : "");
        return {
          id: d.slideKey,
          template: d.templateKey || "title_only",
          label: d.label,
          section: d.section,
          // Generic superset of fields any custom-slide template might
          // consume. Python uses it only for default-application; missing
          // entries skip the default-fill, the value still flows through.
          // R12-followup: added pptx_path + full_bleed so external_pptx
          // and video custom slides aren't silently misconfigured.
          fields: [
            { key: "title", type: "text", default: titleDefault },
            { key: "image", type: "photo" },
            { key: "video_path", type: "video" },
            { key: "pptx_path", type: "pptx" },
            { key: "full_slide", type: "hidden", default: "" },
            { key: "full_bleed", type: "hidden", default: "" },
            { key: "value", type: "text", default: "" },
            { key: "label", type: "text", default: "" },
          ],
        };
      });
    // Disabled originals supply content only for enabled copies in this deck.
    const requiredContentKeys = new Set(allSlideDefs
      .filter(def => def.isEnabled && !def.isArchived && copyDeckAllowed(def, copyIndex, sequenceKeySet ?? deckSlideIds))
      .map(def => copyIndex.rootFor(def)?.slideKey)
      .filter((key): key is string => Boolean(key)));
    const centralStats = await getPlatformCentralStats();
    applyGeneratedSlideDefinitionConfig(
      slides,
      slideDefsWithContent.filter(def => requiredContentKeys.has(def.slideKey) && !isStatsSlideKey(def.slideKey)),
      { centralStats },
    );

    // 4a. Apply per-slide style overrides (data-driven font/layout knobs for
    //     specific slide_ids; future theme builder will replace this static map).
    applySlideStyleOverrides(slides);
    markAutoGenerateStep("style-overrides");

    // 4b. Propagate meeting date from /ppt-builder picker into slide_01_welcome.
    //    Picker always wins over saved SlideDefinition.config for the date field.
    //    Format ISO picker values ("2026-09-30") into welcome display form.
    if (typeof body.meetingDate === "string" && body.meetingDate.trim()) {
      slides["slide_01_welcome"] = {
        ...(slides["slide_01_welcome"] || {}),
        date: formatWelcomeSlideDate(body.meetingDate.trim()),
      };
    }

    // Reference chapters (Kronos) bake the chapter name into theme chrome /
    // logo — keep the welcome line as bare "WELCOME TO" to match the
    // official deck title extract.
    if (chapter.isReferenceChapter && slides["slide_01_welcome"]) {
      slides["slide_01_welcome"] = {
        ...slides["slide_01_welcome"],
        chapter_name: "",
      };
    }

    // 5. Merge with any manual overrides from the request body
    const manualSlides = body.slides || {};
    for (const [slideId, data] of Object.entries(manualSlides)) {
      // Stale client content follows the same ownership rule as saved config.
      if (isEmptyDesignationSlide(slides, slideId)) continue;
      if (data && Object.keys(data as Record<string, unknown>).length > 0) {
        // Merge on top of generator output so callers can override a single
        // field (e.g. title) without wiping members/photo payloads.
        slides[slideId] = {
          ...(slides[slideId] || {}),
          ...(data as Record<string, unknown>),
        };
      }
    }

    // Stats resolve AFTER manual overrides so no raw request can bypass the contract.
    const statsKeys = new Set([
      ...slideDefsWithContent.filter(def => requiredContentKeys.has(def.slideKey) && isStatsSlideKey(def.slideKey)).map(def => def.slideKey),
      ...Object.keys(manualSlides).filter(isStatsSlideKey),
    ]);
    applyGeneratedSlideDefinitionConfig(slides, [...statsKeys].map(slideKey => {
      const stored = slideDefsWithContent.find(def => def.slideKey === slideKey);
      const incoming = manualSlides[slideKey];
      const config = incoming === undefined ? stored?.config
        : incoming && typeof incoming === 'object' && !Array.isArray(incoming)
          ? { ...(stored?.config && typeof stored.config === 'object' && !Array.isArray(stored.config) ? stored.config : {}), ...incoming } : incoming;
      return { slideKey, config, statsConfigVersion: stored?.statsConfigVersion };
    }), { centralStats });

    // After ALL original content overrides: callers cannot supply stale copy data.
    applyCopiesFollowOriginal(slides, slideCopies.map(copy => ({ copyKey: copy.id, rootKey: copy.copy_of })));
    const cardsWarning = statsCardsWarning(Object.entries(slides).map(([slideKey, config]) => ({slideKey, config})));
    if (cardsWarning) { generationWarnings.push(cardsWarning); console.warn(cardsWarning); }
    slideOrder = includeCopySlideOrder(slideOrder, allSlideDefs, copyIndex, sequenceKeySet ?? deckSlideIds);
    // Snapshot the selected definition inputs BEFORE empty-role/media/other
    // data-dependent omissions. These are separate from physical page origins.
    const definitionsByKey = new Map(allSlideDefs.map(def => [def.slideKey, def]));
    const enabledDefinitions = slideOrder.flatMap(slideKey => {
      const def = definitionsByKey.get(slideKey);
      return def?.isEnabled && !def.isArchived && copyDeckAllowed(def, copyIndex, sequenceKeySet ?? deckSlideIds)
        ? [{ slideKey, section: def.section }] : [];
    });

    // Build the `enabled` dict from the FULL SlideDefinition catalog (including
    // disabled rows) so every known slide_id has an explicit boolean. Without
    // this, missing keys flowed into Python's legacy `enabled.get(id, True)`
    // default and disabled slides leaked into the deck (Task C10).
    //
    // M12 (C25/C26): also flip image_slide / video DATA_DRIVEN slides to
    // disabled when their config carries no uploaded asset. Without this,
    // build_image_slide(full_slide=true) and build_video_slide(no video) emit
    // a near-blank or all-black slide that breaks the deck flow. Skipping is
    // consistent with slide-numbering's "count=0 → no position" convention.
    const slideDefsForEnabled = allSlideDefs.map((def) => {
      const effectiveDef = def.copyOfSlideId ? copyIndex.rootFor(def) : def;
      const finalSlideData = slides[def.slideKey];
      const slideAsConfig = finalSlideData && Object.keys(finalSlideData).length > 0
        ? finalSlideData
        : (def.config ?? {});
      const skipFromDeck = slideHasMissingRequiredAsset(
        effectiveDef?.slideKey ?? def.slideKey,
        effectiveDef?.templateKey ?? def.templateKey,
        slideAsConfig
      );
      const deckAllowed = copyDeckAllowed(def, copyIndex, sequenceKeySet ?? deckSlideIds);
      if (def.isEnabled && !def.isArchived && !isInterleaveOnlySlide(def.slideKey, def.templateKey)) {
        if (!deckAllowed) {
          generationWarnings.push(slideWarning("SLIDE_NOT_IN_DECK_ORDER", def.slideKey,
            def.label, "It is not in the selected deck order.", reportCutoff));
        } else if (!effectiveDef) {
          generationWarnings.push(slideWarning("SLIDE_OMITTED", def.slideKey,
            def.label, "Its original slide is unavailable.", reportCutoff));
        } else if (skipFromDeck) {
          generationWarnings.push(slideWarning("SLIDE_SKIPPED_MISSING_MEDIA", def.slideKey,
            def.label, "Its required media is missing.", reportCutoff));
        }
      }
      return {
        slideKey: def.slideKey,
        isEnabled: applyAutoGeneratePayloadVisibility(
          effectiveDef?.slideKey ?? def.slideKey,
          def.isEnabled && !def.isArchived && Boolean(effectiveDef) && !skipFromDeck && deckAllowed &&
            !isEmptyDesignationSlide(slides, effectiveDef?.slideKey ?? def.slideKey),
          finalSlideData,
        ),
      };
    });
    const enabledDict = buildEnabledDict(slideDefsForEnabled, body.enabled);
    const requiredCopyRoots = Object.fromEntries(copyIndex.copies
      .filter(copy => enabledDict[copy.copyKey])
      .map(copy => [copy.rootKey, true]));
    // Python validates assets globally before rendering. Remove unused catalog
    // content (including overflow/manual data), retaining roots needed by copies.
    for (const def of allSlideDefs) {
      if (enabledDict[def.slideKey] || requiredCopyRoots[def.slideKey]) continue;
      const prefix = `${def.slideKey}__`;
      for (const key of Object.keys(slides)) {
        if (key === def.slideKey || (key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)))) delete slides[key];
      }
    }
    markAutoGenerateStep("enabled-dict", {
      enabledTrue: Object.values(enabledDict).filter(Boolean).length,
    });

    const meetingData = {
      slides,
      enabled: enabledDict,
      slide_order: slideOrder,
      custom_slide_defs: customSlideDefs,
      slide_labels: Object.fromEntries(allSlideDefs.map((def) => [def.slideKey, def.label])),
      ...(slideCopies.length ? { slide_copies: slideCopies } : {}),
      warnings: generationWarnings,
      ...(reportCutoff ? { report_cutoff: reportCutoff } : {}),
    };
    markAutoGenerateStep("meeting-data-built", {
      slideKeys: Object.keys(slides).length,
      customDefs: customSlideDefs.length,
    });

    // Detect external_pptx slides and bake relative hyperlinks; collect the
    // slug → source-path map for the zip bundler. Mutates meetingData.slides in place.
    try {
      // Disabled roots are rendering sources for enabled copies. Prepare their
      // attachment targets too without making the root itself visible in the deck.
      // Copies use the root's baked target, including when that root is off.
      // Prepare each source once, then propagate its target before collection.
      const copyAttachmentSwitches = Object.fromEntries(slideCopies.map(copy => [copy.id, false]));
      const externalMap = prepareExternalPptxPayload({ ...meetingData, enabled: { ...enabledDict, ...copyAttachmentSwitches, ...requiredCopyRoots } }, {
        templateKeys: Object.fromEntries(allSlideDefs.map(def => [def.slideKey, def.templateKey])),
        onMissingPresentation: ({ slideKey, attachmentKey, reason }) => {
          const rootKey = stablePublicSlideKey(slideKey);
          const owners = new Set([rootKey, ...copyIndex.copies.filter(copy => copy.rootKey === rootKey).map(copy => copy.copyKey)]);
          for (const definition of allSlideDefs) {
            if (!owners.has(definition.slideKey) || !enabledDict[definition.slideKey]) continue;
            generationWarnings.push(slideWarning("ATTACHMENT_MISSING", definition.slideKey,
              `${definition.label}${attachmentKey !== slideKey ? " (Power Slot)" : ""}`, reason, reportCutoff));
          }
        },
      });
      applyCopiesFollowOriginal(slides, slideCopies.map(copy => ({ copyKey: copy.id, rootKey: copy.copy_of })));
      markAutoGenerateStep("external-prepared", {
        external: Object.keys(externalMap).length,
      });

      // Skip the ppt-builder /meeting-data mirror on the auto-generate job path.
      // Awaiting JSON.stringify of the full Kronos deck here doubled peak memory
      // and contributed to Cloudflare plain 502s (origin worker death). Manual
      // /generate-bundle and ppt-builder keep their own save paths.

      // For the generate call, rewrite /uploads/... → absolute filesystem paths
      // so Python can open the files.
      const resolvedMeetingData = resolveAssetPathsDeep(meetingData) as {
        slides: Record<string, unknown>;
        enabled: Record<string, boolean>;
        slide_order: string[];
        custom_slide_defs: unknown[];
      };
      markAutoGenerateStep("assets-resolved");

      // Round 7 M27 (C34/C36 regression after M26 narrowed M21):
      // Re-suppress standalone deck rendering of interleave-only slides AFTER
      // the asset-resolution walker has already traversed their configs. The
      // walker has now embedded any /uploads/... media into the payload; this
      // post-walk step flips Python's `enabled[slideKey]` to false so
      // `should_render_slide()` skips emitting the blank standalone card.
      //
      // Two slides are affected:
      //   - slide_46a_power_slots (templateKey="power_slot") — items consumed
      //     by the slide_46_weekly_presentation interleave (Round 4 M8).
      //   - slide_60a_fastest_finger_first — assignments consumed by the
      //     slide_66_referrals_testimonials interleave (Round 4 M9).
      //
      // Why post-walk and not in skipFromDeck above: M26 (C41) found that
      // computing skipFromDeck=true at enabled-dict time broke media
      // embedding for the 5 power-slot items. Doing it here, AFTER
      // resolveAssetPathsDeep, gets us both — embedding works AND blank
      // standalones don't ship.
      applyInterleaveSuppression(resolvedMeetingData, allSlideDefs);

      // The shared resolver keeps an unselected reference chapter on its baked
      // base, but allows an explicit selected per-slide or chapter layout to
      // travel through exactly like preview and manual export.
      let payloadToSubmit: Record<string, unknown> = resolvedMeetingData;
      let themeAssetRows: Array<{ id: string; chapterId: string; filename: string }> = [];
      const isReferenceChapter = Boolean(chapter.isReferenceChapter);
      markAutoGenerateStep("layout-gate", {
        isReferenceChapter,
        slug: chapter.slug,
      });
      try {
        const chapterMasterLayouts = prisma.masterLayout?.findMany
          ? await prisma.masterLayout.findMany({
              where: { chapterId, isArchived: false },
              select: { id: true, name: true, document: true },
            })
          : [];
        const layoutAssets = prisma.layoutAsset?.findMany
          ? await prisma.layoutAsset.findMany({
              where: { chapterId },
              select: {
                id: true,
                chapterId: true,
                filename: true,
                width: true,
                height: true,
              },
            })
          : [];
        themeAssetRows = layoutAssets;
        const chapterTheme = effectiveTheme.theme;
        const layoutResolution = resolveChapterSlideLayouts(
          {
            chapterId,
            isReferenceChapter,
            pptLayoutOption: chapter.pptLayoutOption,
            activeLayoutSnapshot:
              chapter.activeLayoutSnapshot as MasterLayoutDocument | null,
            activeMasterLayoutId: chapter.activeMasterLayoutId,
            slideDefs: allSlideDefs.map((d) => ({
              id: d.id,
              chapterId: d.chapterId,
              copyOfSlideId: d.copyOfSlideId,
              slideKey: d.slideKey,
              templateKey: d.templateKey,
              effectiveTemplateKey: runtimeEffectiveTemplateKey(
                resolvedMeetingData.slides[d.slideKey],
              ),
              label: d.label,
              masterLayoutId: d.masterLayoutId,
              appliedLayoutSnapshot: d.appliedLayoutSnapshot as MasterLayoutDocument | null,
            })),
            masterLayouts: chapterMasterLayouts.map((l) => ({
              id: l.id,
              name: l.name,
              document: l.document as MasterLayoutDocument,
            })),
          },
          layoutAssets,
          {
            chapterTheme,
            assetDimensions: buildLayoutAssetDimensions(layoutAssets),
          },
        );
        payloadToSubmit = injectChapterLayouts({
          body: resolvedMeetingData,
          chapterId,
          isReferenceChapter,
          resolution: {
            ...layoutResolution,
            linkedLayoutKeys: expandLinkedLayoutKeys(
              layoutResolution.linkedLayoutKeys,
              Object.keys(resolvedMeetingData.slides),
            ),
          },
        });
      } catch (err) {
        console.warn("[auto-generate] layout injection error:", err);
      }
      // Always sent (also when no slide resolved a layout); LEGACY adds nothing else to the payload.
      payloadToSubmit = attachChapterThemeToPayload(
        payloadToSubmit,
        buildChapterThemePayload(effectiveTheme),
        themeAssetRows,
      );

      markAutoGenerateStep("attachments-start", {
        external: Object.keys(externalMap).length,
        keys: Object.keys(externalMap).slice(0, 20),
      });
      // Absent linked decks get a visible warning. Invalid paths, permissions
      // and file metadata still fail submission; every stat remains bounded.
      const copiedAttachmentGroups = [...new Set(copyIndex.copies.map(copy => copy.rootKey))]
        .filter(rootKey => Object.prototype.hasOwnProperty.call(externalMap, rootKey))
        .map(rootKey => {
          const keys = new Set([rootKey, ...copyIndex.copies.filter(copy => copy.rootKey === rootKey).map(copy => copy.copyKey)]);
          return { rootKey, keys, requested: allSlideDefs.filter(def => keys.has(def.slideKey) && resolvedMeetingData.enabled[def.slideKey]) };
        });
      const { attachments, warnings: attachmentWarnings } = await collectSkipSafeAttachments(
        externalMap, payloadToSubmit,
        Object.fromEntries(allSlideDefs.map((def) => [def.slideKey, def.label])),
      );
      // Name every requested root/copy sharing an absent target, excluding switches
      // that were already off, without changing non-copy attachment handling.
      const missingCopiedAttachments = copiedAttachmentGroups.filter(group =>
        !attachments.some(attachment => attachment.memberName === `presentations/${group.rootKey}.pptx`));
      generationWarnings.push(...attachmentWarnings.filter(warning =>
        !missingCopiedAttachments.some(group => group.keys.has(warning.slideKey)))
        .map(warning => ({ ...warning, ...(reportCutoff ? { cutoffDate: reportCutoff } : {}) })));
      for (const group of missingCopiedAttachments) {
        for (const definition of group.requested) {
          generationWarnings.push(slideWarning("ATTACHMENT_MISSING", definition.slideKey,
            definition.label, "Its linked PowerPoint file is missing.", reportCutoff));
        }
      }
      payloadToSubmit = { ...payloadToSubmit, warnings: generationWarnings };
      markAutoGenerateStep("attachments", {
        count: attachments.length,
        requested: Object.keys(externalMap).length,
        members: attachments.map((a) => a.memberName),
      });
      const fingerprint = createPptJobFingerprint({
        chapterId,
        // Omitted-role enable/section changes can leave the render payload
        // identical. Do not attach a different input snapshot to a reused job.
        // A sample deck never shares a cache key with a real deck, even if the payload text were equal.
        // This marker is part of the fingerprint only; it is not sent to the renderer.
        payload: { ...payloadToSubmit, numberingDefinitions: enabledDefinitions, ...(sample ? { sampleDeck: true } : {}) },
        attachments,
        rendererVersion: getDeployedBuildVersion(),
      });
      markAutoGenerateStep("fingerprint", { fingerprint: fingerprint.slice(0, 12) });
      // A sample deck never reserves numbering. With no selection, the record, reject and cache steps below
      // are all skipped (they are guarded by `selection`), exactly as when reserving fails.
      const selection = sample ? null : await reserveDeckNumberingSelection(chapterId)
        .catch(() => { console.error("[auto-generate] numbering selection failed"); return null; });
      const job = await submitPptJob({
        fingerprint,
        chapterId,
        downloadFilename: sample
          ? `${SAMPLE_FILENAME_PREFIX}${buildZipDownloadFilename(chapter.name)}`
          : buildZipDownloadFilename(chapter.name),
        payload: payloadToSubmit,
        attachments,
        contractVersion: 1,
      }).catch(async error => {
        if (selection && error instanceof PptJobHttpError && [400, 429, 507].includes(error.status)) {
          await rejectDeckNumberingSelection(chapterId, selection)
            .catch(() => console.error("[auto-generate] numbering rejection cache failed"));
        }
        throw error;
      });
      markAutoGenerateStep("submitted", { jobId: job.jobId });
      if (job.chapterId !== chapterId) throw new TypeError("PPT admission chapter mismatch");
      const bound = selection && await recordDeckNumberingDefinitions(chapterId, job.jobId, enabledDefinitions, selection)
        .catch(() => { console.error("[auto-generate] numbering snapshot cache failed"); return false; });
      // A poll may have observed READY before admission returned. Unbound polls
      // cannot publish; after binding, repair from a fresh exact-job lookup.
      // READY reuse needs no extra lookup. Failure here leaves normal polling
      // available and never cancels an admitted generation.
      const completed = bound && (job.status === "READY" ? job :
        ["QUEUED", "RUNNING"].includes(job.status) ? await getPptJob(job.jobId, NUMBERING_REPAIR_TIMEOUT_MS)
          .catch(() => { console.error("[auto-generate] numbering completion lookup failed"); return null; }) : null);
      if (selection && completed && completed.jobId === job.jobId && completed.chapterId === chapterId &&
        completed.status === "READY" && completed.completedAt) {
        await cacheDeckNumberingIfNewer({ chapterId, jobId: completed.jobId, slideKeys: completed.slideKeys,
          slidesCount: completed.slidesCount ?? completed.slideKeys.length, generatedAt: completed.completedAt }, { selection })
          .catch(() => console.error("[auto-generate] numbering cache failed"));
      }
      return NextResponse.json(addPublicPptJobUrls(job), { status: 202 });
    } catch (error) {
      console.error("[auto-generate] job submission failed:", error);
      return jobSubmissionErrorResponse(error);
    }
  } catch (e) {
    if (e instanceof StatsConfigError) return NextResponse.json({ code: e.code, error: e.code }, { status: e.status });
    console.error("[auto-generate] prepare failed:", e);
    return errorResponse("Failed to prepare PPT generation", 500);
  }
}

