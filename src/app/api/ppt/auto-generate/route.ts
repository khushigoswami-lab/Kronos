import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  buildDesignationSlides,
  buildRulesBasedSlides,
  buildDataDrivenSlides,
} from "@/lib/ppt";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";
import type { SlideData, MemberForSlide } from "@/lib/ppt";
import {
  buildBundleResponse,
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "@/lib/ppt/bundle";
import { SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import { applySlideStyleOverrides } from "@/lib/ppt/slide-style-overrides";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import {
  slideHasMissingRequiredAsset,
  isInterleaveOnlySlide,
} from "@/lib/ppt/slide-asset-check";
import { deriveCloneTitle, looksLikeClone } from "@/lib/ppt/clone-title-helper";
import { computeCutoffTimestamp } from "@/lib/ppt/cutoff-timestamp";
import {
  PPT_DECK_TYPES,
  slideIdsForDeckType,
} from "@/lib/ppt/deck-type";
import { orderSlideKeysBySequence } from "@/lib/ppt/apply-ppt-sequence";
import { isTrafficLightSlideEnabled } from "@/lib/ppt/traffic-light-enablement";
import { applyAutoGeneratePayloadVisibility } from "./enabled-definitions";
import type { MeetingDay } from "@prisma/client";
import {
  assertPptGenerationAllowed,
  logPptGeneration,
  PptGenerationRateLimitError,
} from "@/lib/ppt/generation-limits-service";

// Fields that the designation generator owns — config must not override these
// for DESIGNATION slides. Keeping them in config causes stale data after role
// displayMode/member changes.
const ROLE_MANAGED_KEYS = new Set([
  "name",
  "subtitle",
  "photo",
  "people",
  "rows",
  "company",
  "category",
]);

// Fields the designation generator CONSUMES from SlideDefinition.config but
// does NOT re-emit on the slide data. These get dropped from the
// config-merge step for DESIGNATION slides so they don't leak into the
// payload sent to ppt-service (which doesn't know what to do with them).
const GENERATOR_CONSUMED_CONFIG_KEYS = new Set([
  // Per-sponsor video map keyed by memberId. Read by emitSponsorSequence
  // and inlined into __unit:"video" slide units; the raw map shouldn't
  // travel further.
  "sponsor_videos",
]);

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

const autoGenerateRequestSchema = z.object({
  deckType: z.enum(PPT_DECK_TYPES).optional(),
  sequenceId: z.string().uuid().optional(),
}).passthrough();

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Richer chapter fetch that includes the slip-cutoff configuration needed by
 * `computeCutoffForRequest` (R14 MR-C). Returns null if no ACTIVE chapter is
 * present so callers can decide how to surface the failure.
 */
type ChapterWithCutoff = {
  id: string;
  meetingDay: MeetingDay;
  timezone: string;
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
  pptLayoutOption: string;
};

async function getChapter(preferredChapterId?: string | null): Promise<ChapterWithCutoff | null> {
  return prisma.chapter.findFirst({
    where: preferredChapterId
      ? { id: preferredChapterId, status: "ACTIVE" }
      : { status: "ACTIVE" },
    select: {
      id: true,
      meetingDay: true,
      timezone: true,
      slipCutoffDayOffset: true,
      slipCutoffTimeOfDay: true,
      pptLayoutOption: true,
    },
  });
}

/**
 * R14 MR-C helper: turn a request body + chapter into the slip-cutoff Date the
 * data-layer loaders should filter by.
 *
 * - Returns `undefined` when no `meetingDate` is in the body. The downstream
 *   loaders (`loadRulesBasedCounts`, `buildRulesBasedSlides`) interpret that
 *   as "no filter — match pre-R14 behavior". This preserves backward compat
 *   for legacy callers that don't pass a meeting date.
 * - Throws `Error("Invalid meeting date for chapter meetingDay")` if the
 *   parsed weekday doesn't line up with the chapter's configured meetingDay.
 *   The POST handler converts this to a 400.
 * - Throws `Error("Invalid meeting date")` if the string can't be parsed.
 *
 * Extracted from the POST handler so the cutoff-computation path is unit-
 * testable without standing up every dependency the route pulls in.
 */
export function computeCutoffForRequest(
  body: { meetingDate?: unknown },
  chapter: Pick<
    ChapterWithCutoff,
    "meetingDay" | "timezone" | "slipCutoffDayOffset" | "slipCutoffTimeOfDay"
  >,
): Date | undefined {
  const raw = typeof body.meetingDate === "string" ? body.meetingDate.trim() : "";
  if (!raw) return undefined;

  // Parse as a calendar date in UTC. `new Date("YYYY-MM-DD")` is spec-defined
  // as UTC midnight, so the weekday derived from it matches the calendar day
  // regardless of where the server lives.
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid meeting date");
  }

  return computeCutoffTimestamp(parsed, {
    meetingDay: chapter.meetingDay,
    timezone: chapter.timezone,
    slipCutoffDayOffset: chapter.slipCutoffDayOffset,
    slipCutoffTimeOfDay: chapter.slipCutoffTimeOfDay,
  });
}

/** Shared member select shape used by both GET and POST */
const MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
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
export async function GET() {
  try {
    const session = await auth();
    const chapter = await getChapter(session?.user?.chapterId ?? null);
    const chapterId = chapter?.id ?? "default";

    const members = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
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

    // Get latest scores for champions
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
        where: { chapterId, month: latestMonth.month },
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
    const body = await request.json();
    const session = await auth();
    const parsedBody = autoGenerateRequestSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid deckType" },
        { status: 400 },
      );
    }
    const deckSlideIds = slideIdsForDeckType(
      parsedBody.data.deckType ?? "DEFAULT_MEETING_SEQUENCE",
    );
    const chapter = await getChapter(session?.user?.chapterId ?? null);
    const chapterId = chapter?.id ?? "default";

    if (chapter?.id) {
      try {
        await assertPptGenerationAllowed(chapter.id);
      } catch (err) {
        if (err instanceof PptGenerationRateLimitError) {
          return NextResponse.json(
            { error: err.message, counts: err.counts },
            { status: 429 },
          );
        }
        throw err;
      }
    }

    // R14 MR-C: derive the slip-cutoff timestamp from `body.meetingDate` and
    // the chapter's cutoff config. `undefined` means "no filter" (legacy
    // behavior; happens when a caller omits meetingDate). If the meeting date
    // doesn't fall on the chapter's configured meetingDay, surface a 400
    // rather than letting computeCutoffTimestamp's throw bubble as a 500.
    let cutoff: Date | undefined;
    if (chapter) {
      try {
        cutoff = computeCutoffForRequest(body, chapter);
      } catch {
        return NextResponse.json(
          { error: "Invalid meeting date for chapter meetingDay" },
          { status: 400 },
        );
      }
    }
    if (cutoff) {
      console.info("[ppt] applying slip-cutoff filter", {
        meetingDate: body.meetingDate,
        cutoff: cutoff.toISOString(),
      });
    }

    // Fetch all active members with profile data
    const members = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: MEMBER_SELECT,
    });

    // Build slides using generators
    const slides: Record<string, SlideData> = {};

    // 1. Designation-based slides (roles → people on slides)
    const autoFilledRoles = await buildDesignationSlides(slides, chapterId);

    const seatingMembers = await loadPublishedSeatingMembers(chapterId);

    // 2. Rules-based slides (weekly presentation, champions, green smiley, clubs)
    //    Pass the R14 cutoff so RawActivityData reads filter to rows imported
    //    before the slip-cutoff anchor (or unfiltered when cutoff is undefined).
    await buildRulesBasedSlides(
      slides,
      chapterId,
      members as MemberForSlide[],
      body,
      seatingMembers as MemberForSlide[] | null,
      cutoff,
    );

    // 3. Data-driven slides (welcome, referrals, stats)
    await buildDataDrivenSlides(slides, members as MemberForSlide[], body, chapterId);

    // 3.5. Per-slide content from SlideDefinition.config — set via the slide-manager
    //      "Edit Content" panel. Merges on top of generator output so user-saved
    //      values (e.g. National Anthem video_path, Code of Ethics body) win over
    //      empty defaults. body.slides (step 4) still overrides everything.
    //
    //      Important: DO NOT resolve /uploads paths yet. prepareExternalPptxPayload
    //      below needs to see the /uploads/ prefix to identify external-pptx
    //      slides; resolveAssetPathsDeep runs after that, just before forwarding.
    const slideDefsWithContent = await prisma.slideDefinition.findMany({
      where: { chapterId, isEnabled: true, isArchived: false },
      select: { slideKey: true, config: true },
    });

    // User-saved slide order from the slide-manager "Reorder" UI. We fetch ALL
    // slides (not just enabled) so the Python side has a stable full-catalog
    // order — `enabled` filters out disabled ones later.
    //
    // Also pull the fields Python needs to render user-created custom slides
    // (which are NOT in meeting_config.MEETING_SLIDES). `isCustom=true` is set
    // by the POST /slide-definitions handler and by the clone endpoint.
    const allSlideDefs = await prisma.slideDefinition.findMany({
      where: { chapterId, isArchived: false },
      orderBy: { displayOrder: "asc" },
      select: {
        id: true,
        slideKey: true,
        templateKey: true,
        label: true,
        section: true,
        isCustom: true,
        isEnabled: true,
        config: true,
      },
    });
    let slideOrder = allSlideDefs.map((d) => d.slideKey);
    let sequenceKeySet: Set<string> | null = null;
    if (parsedBody.data.sequenceId) {
      const sequence = await prisma.pptSequence.findFirst({
        where: { id: parsedBody.data.sequenceId, chapterId },
        select: { orderedSlideDefinitionIds: true, deckType: true },
      });
      if (!sequence) {
        return NextResponse.json({ error: "Sequence not found" }, { status: 404 });
      }
      const orderedIds = Array.isArray(sequence.orderedSlideDefinitionIds)
        ? (sequence.orderedSlideDefinitionIds as string[])
        : [];
      slideOrder = orderSlideKeysBySequence(orderedIds, allSlideDefs);
      sequenceKeySet = new Set(slideOrder);
    }

    // Custom slides (created via slide-manager UI) aren't in MEETING_SLIDES
    // on the Python side, so ppt-service wouldn't iterate over them without
    // this hint. Pass enough metadata for Python to synthesise a slide_def.
    // `fields` is intentionally a generic superset so the common templates
    // (image_slide, title_only, big_value, text_content) can pull what they
    // need from slide_data. See meeting_config.py for the full field schema.
    const customSlideDefs = allSlideDefs
      .filter((d) => d.isCustom)
      .map((d) => {
        // M19 / R11 M33: Strip trailing " (Copy)" the clone API appends so the
        // rendered title matches the original slide's title rather than the
        // in-UI label. R11 M33 narrowed this: ONLY fire for labels that look
        // like clones (i.e. end in "(Copy)"). For fresh custom slides whose
        // label is just a UI-row description (e.g. "Just a slide"), pass an
        // empty default so the renderer falls through to its empty-title
        // default rather than leaking the row label into the deck title.
        // See src/lib/ppt/clone-title-helper.ts for the load-bearing transform.
        const titleDefault = looksLikeClone(d.label) ? deriveCloneTitle(d.label) : "";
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
    for (const def of slideDefsWithContent) {
      const cfg = def.config;
      if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) continue;
      const cfgObj = cfg as Record<string, unknown>;
      if (Object.keys(cfgObj).length === 0) continue;

      // For DESIGNATION slides, drop role-managed keys from the config ONLY when the
      // generator has already produced a value for that key (meaning a role is mapped
      // and was the authoritative source). If no role is mapped to the slide, the
      // saved config is the only source — keep it verbatim. This fixes:
      //   - role displayMode change flows through on regeneration (role-owned wins)
      //   - manually-populated DESIGNATION slides without a role link still render
      const spec = SLIDE_SPEC_MAP.get(def.slideKey);
      let effectiveCfg: Record<string, unknown> = cfgObj;
      if (spec?.type === "DESIGNATION") {
        const generatorOutput = slides[def.slideKey] || {};
        effectiveCfg = {};
        for (const [k, v] of Object.entries(cfgObj)) {
          // Always strip generator-consumed keys (e.g. sponsor_videos) — the
          // generator already inlined the resolved values; the raw map
          // shouldn't leak into the python payload.
          if (GENERATOR_CONSUMED_CONFIG_KEYS.has(k)) continue;
          const isRoleManaged = ROLE_MANAGED_KEYS.has(k);
          const generatorProvided = k in generatorOutput;
          // Skip the key only if it's role-managed AND generator has a value for it.
          if (isRoleManaged && generatorProvided) continue;
          effectiveCfg[k] = v;
        }
      }

      slides[def.slideKey] = {
        ...(slides[def.slideKey] || {}),
        ...effectiveCfg,
      };
    }

    // 4a. Apply per-slide style overrides (data-driven font/layout knobs for
    //     specific slide_ids; future theme builder will replace this static map).
    applySlideStyleOverrides(slides);

    // 4b. Propagate meeting date from /ppt-builder picker into slide_01_welcome.
    //    Picker always wins over saved SlideDefinition.config for the date field.
    if (typeof body.meetingDate === "string" && body.meetingDate.trim()) {
      slides["slide_01_welcome"] = {
        ...(slides["slide_01_welcome"] || {}),
        date: body.meetingDate.trim(),
      };
    }

    // 5. Merge with any manual overrides from the request body
    const manualSlides = body.slides || {};
    for (const [slideId, data] of Object.entries(manualSlides)) {
      if (data && Object.keys(data as Record<string, unknown>).length > 0) {
        slides[slideId] = data as Record<string, unknown>;
      }
    }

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
      const finalSlideData = slides[def.slideKey];
      const slideAsConfig = finalSlideData && Object.keys(finalSlideData).length > 0
        ? finalSlideData
        : (def.config ?? {});
      const skipFromDeck = slideHasMissingRequiredAsset(
        def.slideKey,
        def.templateKey,
        slideAsConfig
      );
      return {
        slideKey: def.slideKey,
        isEnabled: applyAutoGeneratePayloadVisibility(
          def.slideKey,
          isTrafficLightSlideEnabled({
            slideKey: def.slideKey,
            isEnabled:
              def.isEnabled &&
              !skipFromDeck &&
              (sequenceKeySet ? sequenceKeySet.has(def.slideKey) : (deckSlideIds?.has(def.slideKey) ?? true)),
            pptLayoutOption: chapter?.pptLayoutOption,
          }),
          finalSlideData,
        ),
      };
    });
    const enabledDict = buildEnabledDict(slideDefsForEnabled, body.enabled);

    const meetingData = {
      slides,
      enabled: enabledDict,
      slide_order: slideOrder,
      custom_slide_defs: customSlideDefs,
    };

    // Detect external_pptx slides and bake relative hyperlinks; collect the
    // slug → source-path map for the zip bundler. Mutates meetingData.slides in place.
    const externalMap = prepareExternalPptxPayload(meetingData);

    // Save the pre-resolve version (human-readable /uploads paths preserved;
    // pptx_rel_target now baked) so ppt-builder can read it back unchanged.
    await fetch(`${PPT_SERVICE_URL}/meeting-data`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(meetingData),
    });

    // For the generate call, rewrite /uploads/... → absolute filesystem paths
    // so Python can open the files.
    const resolvedMeetingData = resolveAssetPathsDeep(meetingData) as {
      slides: Record<string, unknown>;
      enabled: Record<string, boolean>;
      slide_order: string[];
      custom_slide_defs: unknown[];
    };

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
    for (const def of allSlideDefs) {
      if (isInterleaveOnlySlide(def.slideKey, def.templateKey)) {
        resolvedMeetingData.enabled[def.slideKey] = false;
      }
    }

    const genRes = await fetch(`${PPT_SERVICE_URL}/generate-full`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(resolvedMeetingData),
    });
    const genData = (await genRes.json()) as {
      filename?: string;
      error?: string;
      slides_count?: number;
      slide_keys?: (string | null)[];
    };

    if (genData.error || !genData.filename || !genData.filename.endsWith(".pptx")) {
      return NextResponse.json(
        { error: genData.error || "ppt-service did not return a .pptx filename" },
        { status: 500 },
      );
    }

    // R12-architecture: cache the deck's slide_keys-per-position on the
    // Chapter row so /slide-manager numbering reads from authoritative
    // Python output rather than re-deriving the count via a shadow
    // implementation. `slide_keys` is aligned 1:1 with `prs.slides` (the
    // actual rendered deck). Best-effort write — a cache failure must not
    // block returning the deck to the user.
    if (Array.isArray(genData.slide_keys) && genData.slide_keys.length > 0) {
      try {
        await prisma.chapter.update({
          where: { id: chapterId },
          data: {
            lastDeckNumbering: {
              slideKeys: genData.slide_keys,
              slidesCount: genData.slides_count ?? genData.slide_keys.length,
              generatedAt: new Date().toISOString(),
            },
          },
        });
      } catch (cacheErr) {
        console.error("[auto-generate] Failed to cache deck numbering:", cacheErr);
      }
    }

    // Fetch the generated deck and return a bundle (zip if external slides, pptx otherwise).
    const mainRes = await fetch(`${PPT_SERVICE_URL}/static/downloads/${genData.filename}`);
    if (!mainRes.ok) {
      return NextResponse.json(
        { error: `Failed to fetch generated pptx (${mainRes.status})` },
        { status: 502 },
      );
    }
    const mainBuf = Buffer.from(await mainRes.arrayBuffer());

    // Build a human-friendly download filename: `BNI_Kronos_Meeting_YYYY-MM-DD_HH-MM-SS.pptx`
    // using the server's current time. Server-side file keeps its uuid suffix
    // so concurrent /generate-full requests don't collide on disk; the
    // browser save dialog uses this friendlier name via Content-Disposition.
    const downloadFilename = buildDownloadFilename();
    const response = await buildBundleResponse(downloadFilename, mainBuf, externalMap);

    // Pass back metadata the UI uses for its toast. Clients read these as
    // custom response headers; missing values fall back gracefully on the client.
    const slidesGenerated = genData.slides_count ?? Object.keys(slides).length;
    response.headers.set("X-Slides-Generated", String(slidesGenerated));
    response.headers.set(
      "X-Auto-Filled-Roles",
      encodeURIComponent(JSON.stringify(autoFilledRoles)),
    );
    response.headers.set("X-Has-Bundle", Object.keys(externalMap).length > 0 ? "1" : "0");

    if (chapter?.id) {
      await logPptGeneration(chapter.id, "auto-generate");
    }

    return response;
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

/**
 * Format current time (in Asia/Kolkata / IST) into a filename-safe ISO-like
 * string: `YYYY-MM-DD_HH-MM-SS`. Colons replaced with dashes (Windows-safe).
 * Server runs in UTC; chapter is India-based, so the admin reading the
 * filename wants local IST wall-clock time, not UTC.
 *
 * Each generation gets a unique filename — user can re-download during
 * testing without the browser silently overwriting the previous file.
 */
export function buildDownloadFilename(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  // Node v8/ICU returns "24" for midnight in some releases when hour12:false;
  // normalise to "00" so the filename is always a valid ISO-like timestamp.
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `BNI_Kronos_Meeting_${get("year")}-${get("month")}-${get("day")}_${hour}-${get("minute")}-${get("second")}.pptx`;
}

