import { prisma } from "@/lib/prisma";
import { SlideData, MemberForSlide, resolvePhotoPath, resolveUploadPath, fullName } from "../types";
import { loadPublishedSeatingMembers, resolveMemberCardRoster } from "../seating-members";
import { categoryLeaf, resolveCategorySubtitle } from "../resolve-category-subtitle";
import { filterConsecutiveGreenMembers } from "../rules/consecutive-green-members";
import { previousCalendarMonths } from "../rules/previous-calendar-months.mjs";
import { previousCalendarMonth } from "../rules/previous-calendar-month";
import { topByMetric } from "../rules/top-by-metric";
import { colorStatusToHex, prevMonthKeyFromMeetingDate } from "../rules/photo-ring-color";
import {
  CLUB_TIERS,
  classifyClubTier,
  parseLifetimeSponsorships,
} from "../rules/club-tiers";
import { computeInterleavedPositions } from "../interleave-positions.mjs";
import { generateBirthdaySlides } from "./birthdays.mjs";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { normalizeApprovedWeeklyMedia } from "../approved-weekly-media";
import { buildChampionPagePlan } from "../champion-pages.mjs";
import { formatMembershipTenure } from "@/lib/membership-tenure/formatter";
import { designationRolePageSizes } from "../designation-slide-count.mjs";
import { isEmptyDesignationSlide } from "./designation-core.mjs";

function resolveTenureText(
  member: MemberForSlide,
  meetingDateStr?: string,
): string {
  if (member.bniTotalMonths != null && Number.isFinite(member.bniTotalMonths)) {
    return formatMembershipTenure(member.bniTotalMonths);
  }
  const rawJoin = member.joinDate ?? member.profile?.joinDate;
  if (!rawJoin) return "";
  const joinDate = new Date(rawJoin);
  if (isNaN(joinDate.getTime())) return "";
  const refDate = meetingDateStr && !isNaN(new Date(meetingDateStr).getTime())
    ? new Date(meetingDateStr)
    : new Date();
  const elapsed = (refDate.getFullYear() - joinDate.getFullYear()) * 12 +
    (refDate.getMonth() - joinDate.getMonth());
  return formatMembershipTenure(elapsed > 0 ? elapsed : 0);
}

// Comparison only: mirror the existing ppt-service/theme.py title_case name
// pass. titleCaseName differs on commas, trailing dots and lower-case "dr",
// so using it here would sort some names differently from the printed cards.
function recognitionPrintedName(name: string): string {
  // Explicit Python str.isspace()/re \s contract, including NEL and the four
  // information separators. JS \s/trim misses those and adds U+FEFF, which
  // Python keeps inside a word. Keep this pass aligned with theme.title_case;
  // the generated payload name (including fullName's existing trim) is input.
  const pythonWhitespace = /[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;
  const split = name
    .replace(/\b(Dr|DR|dr|CA|CS|LVH|LT|VP|ST|BNI|IT|HR)\.([A-Za-z])/g, "$1. $2")
    .replace(/\b(Dr\.?|DR\.?|dr\.?|CA\.?|CS\.?|LVH\.?|LT\.?|VP\.?|ST\.?|BNI\.?|IT\.?|HR\.?)(?=[A-Z][a-z])/g, "$1 ");
  const upperPrefixes = new Set(["CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);
  return split.split(pythonWhitespace).filter(Boolean).map(word => {
    const stripped = word.replace(/\.+$/, "");
    if (upperPrefixes.has(stripped.toUpperCase())) {
      return stripped.toUpperCase() + (word.endsWith(".") ? "." : "");
    }
    if (["Dr.", "DR.", "dr.", "Dr", "DR"].includes(word)) return "Dr.";
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(" ").replace(/(^|[(/\[]| - )([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toUpperCase());
}

function compareRecognitionMembers(
  left: { memberId: string; name: string },
  right: { memberId: string; name: string },
): number {
  return recognitionPrintedName(left.name).localeCompare(recognitionPrintedName(right.name), "en", { sensitivity: "accent" }) ||
    left.memberId.localeCompare(right.memberId, "en");
}

function clearRecognitionPages(slides: Record<string, SlideData>, slideKey: string): void {
  for (const key of Object.keys(slides)) {
    if (key === slideKey || (key.startsWith(`${slideKey}__`) && /^\d+$/.test(key.slice(slideKey.length + 2)))) {
      delete slides[key];
    }
  }
}

// Designation pages were built before the rules pass. Reload this recognition
// role's ACTIVE members so sorting occurs across the whole group before pages
// are split, and inactive holders cannot survive in a fallback page.
async function rebuildRecognitionFallback(
  slides: Record<string, SlideData>, chapterId: string, slideKey: string,
): Promise<void> {
  const existing = slides[slideKey];
  if (!existing) return;
  // Rebuild the physical grid contract with the new pages; the previous
  // roster/capacity may no longer describe either their count or photo size.
  const baseData = { ...existing };
  delete baseData._designation_layout_count;
  const assignments = await prisma.chapterDesignation.findMany({
    where: {
      chapterId, member: { status: "ACTIVE" },
      roleDefinition: { slideMappings: { some: { chapterId, slideId: slideKey } } },
    },
    select: {
      roleDefinition: { select: { maxPerSlide: true } },
      member: { select: {
        id: true, status: true, firstName: true, lastName: true,
        profile: { select: {
          memberPhotoUrl: true, photoCropX: true, photoCropY: true, photoCropZoom: true,
          displayFirstName: true, displayLastName: true,
        } },
      } },
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
  });
  const activeAssignments = assignments.filter((a) => !a.member?.status || a.member.status === "ACTIVE");
  clearRecognitionPages(slides, slideKey);
  const people = activeAssignments.map(({ member }) => ({
    memberId: member.id, name: fullName(member).trim(),
    photo: resolvePhotoPath(member.profile?.memberPhotoUrl),
    photo_crop_x: member.profile?.photoCropX ?? null,
    photo_crop_y: member.profile?.photoCropY ?? null,
    photo_crop_zoom: member.profile?.photoCropZoom ?? null,
  })).sort(compareRecognitionMembers);
  if (people.length === 0) {
    slides[slideKey] = {
      ...baseData,
      _template_key: "multi_person",
      roleDisplayMode: "MEMBER_NAME",
      memberFields: { role: false, category: false, company: false },
      people: [],
      memberCardFacts: [],
    };
    return;
  }
  const configuredSize = assignments[0]?.roleDefinition.maxPerSlide;
  const pageSizes = designationRolePageSizes(people.length, "multi_person", configuredSize);
  const layoutContract = pageSizes.length > 1
    ? { _designation_layout_count: Math.max(...pageSizes) } : {};
  let offset = 0;
  pageSizes.forEach((size: number, index: number) => {
    const page = people.slice(offset, offset + size).map(({ name, photo, photo_crop_x, photo_crop_y, photo_crop_zoom }) =>
      ({ name, photo, photo_crop_x, photo_crop_y, photo_crop_zoom }));
    offset += size;
    slides[index === 0 ? slideKey : `${slideKey}__${index + 1}`] = {
      ...baseData, ...layoutContract, _template_key: "multi_person", roleDisplayMode: "MEMBER_NAME",
      memberFields: { role: false, category: false, company: false },
      people: page,
      // Saved atomic card masters consume these facts separately from people.
      memberCardFacts: page.map(() => ({ assignment: "", category: "", company: "" })),
    };
  });
}

// Line-2 label for rules-based slides: returns the company name. Falls back
// to the resolved category when company is blank so cards still have a
// visible subtitle. Never joins company + category — that was the old bug
// (slides rendered "Acme Inc - Construction" on one line).
type CategorySource = {
  company: string;
  category: string;
  profile: { companyName?: string | null; presentingCategory?: string | null; bniCategory?: string | null } | null;
};

function companyLine(member: CategorySource, opts: { leafOnly?: boolean } = {}): string {
  const company = (member.profile?.companyName || member.company || "").trim();
  if (company) return company;
  return memberCategoryForCard(member, opts);
}

// Champions print a short category, never a full BNI path. The Member-table
// value is the raw BNI import ("A > B > B"), so it is reduced to its leaf
// like the taxonomy path is; an author-entered presenting category still wins.
function memberCategoryForCard(member: CategorySource, opts: { leafOnly?: boolean } = {}): string {
  return resolveCategorySubtitle({
    presentingCategory: member.profile?.presentingCategory,
    bniCategory: member.profile?.bniCategory,
    memberCategory: opts.leafOnly ? categoryLeaf(member.category) : member.category,
  });
}

export async function buildRulesBasedSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  members: MemberForSlide[],
  body: { meetingDate?: string; weeklyMembers?: string[] },
  seatingMembers?: MemberForSlide[] | null,
  cutoff?: Date,
): Promise<Array<{ code: string; slideKey: string; configuredCap: number; requiredPages: number }>> {
  const generationWarnings: Array<{
    code: string;
    slideKey: string;
    configuredCap: number;
    requiredPages: number;
  }> = [];
  // R14 (MR-C): when `cutoff` is provided, every RawActivityData read excludes
  // rows imported at or after the cutoff timestamp. When undefined, the filter
  // is an empty object so the original query semantics are preserved.
  const importedAtFilter = cutoff ? { importedAt: { lt: cutoff } } : {};

  // ── Weekly Presentation slides ──
  // seatingMembers is pre-loaded by the caller (auto-generate/route.ts) to avoid
  // a duplicate DB round-trip. If not provided, load here.
  const resolvedSeatingMembers = seatingMembers !== undefined
    ? seatingMembers
    : await loadPublishedSeatingMembers(chapterId);
  const weeklyMembers = resolveMemberCardRoster(
    members,
    { weeklyMembers: body.weeklyMembers },
    resolvedSeatingMembers ?? undefined,
  ).members;

  if (weeklyMembers.length > 0) {
    // Build a memberId → photo_ring_color hex lookup for the PREVIOUS-month
    // MonthlyScore of every presenting member. Absent score ⇒ null (renders
    // the legacy 2pt #BFBFBF grey border on the main photo).
    const weeklyMemberIds = weeklyMembers.map((m) => m.id).filter((v): v is string => Boolean(v));
    const ringPrevMonth = prevMonthKeyFromMeetingDate(body.meetingDate);
    const ringScoreRows = weeklyMemberIds.length > 0
      ? await prisma.monthlyScore.findMany({
          where: { memberId: { in: weeklyMemberIds }, month: ringPrevMonth },
          select: { memberId: true, colorStatus: true },
        })
      : [];
    const ringColorByMemberId = new Map<string, string | null>();
    for (const r of ringScoreRows) {
      ringColorByMemberId.set(r.memberId, colorStatusToHex(r.colorStatus));
    }

    // Look up chapter soundtrack — filePath is the absolute on-disk path that
    // Python's FFmpeg mix step needs (not the stream URL).
    const audioTrack = await prisma.chapterAudioTrack.findUnique({
      where: { chapterId },
      select: { filePath: true },
    });

    const weeklyCards: Record<string, unknown>[] = [];
    for (let i = 0; i < weeklyMembers.length; i++) {
      const member = weeklyMembers[i];
      const profile = member?.profile;
      const approvedMedia = normalizeApprovedWeeklyMedia(profile ?? {});
      const approvedVideo = approvedMedia.video ? resolveUploadPath(approvedMedia.video) : "";
      const approvedPhotos = approvedMedia.photos.map(resolveUploadPath).filter(Boolean);
      // C8 (2026-05-03): no wrap-around — last slide gets no next_presenter.
      // Python's `if next_pres:` check then skips rendering the line entirely.
      const nextMember = weeklyMembers[i + 1] ?? null;
      const nextMemberName = nextMember ? fullName(nextMember) : "";
      const ringColor = member?.id ? ringColorByMemberId.get(member.id) ?? null : null;

      weeklyCards.push({
        member_id: member?.id ?? "",
        name: fullName(member),
        company: profile?.companyName || member?.company || "",
        business_type: resolveCategorySubtitle({
          presentingCategory: profile?.presentingCategory,
          bniCategory: profile?.bniCategory,
          memberCategory: member?.category,
        }),
        photo: resolvePhotoPath(profile?.memberPhotoUrl),
        // Photo crop positioning forwarded to ppt-service. NULL = legacy
        // default (centered, fit-cover, no zoom).
        photo_crop_x: profile?.photoCropX ?? null,
        photo_crop_y: profile?.photoCropY ?? null,
        photo_crop_zoom: profile?.photoCropZoom ?? null,
        company_logo: resolvePhotoPath(profile?.companyLogoUrl),
        video_path: approvedVideo,
        productServiceVideo: approvedVideo,
        productPhotos: approvedPhotos,
        timer: "30",
        show_timer: true,
        next_presenter: nextMemberName,
        photo_ring_color: ringColor,
        membership_tenure_text: resolveTenureText(member, body.meetingDate),
        audio_file: audioTrack?.filePath ?? null,
      });
    }
    // ── C18: Power Slot interleave into weekly cards ──
    // Load slide_46a_power_slots config from DB. If enabled + has slots,
    // splice them into weeklyCards at evenly-spaced positions and rewire
    // next_presenter on the surrounding cards.
    const psRow = await prisma.slideDefinition.findUnique({
      where: { chapterId_slideKey: { chapterId, slideKey: "slide_46a_power_slots" }, isArchived: false },
      select: { isEnabled: true, config: true },
    });
    const powerSlots: Array<{ order: number; title?: string; media_path: string; media_type: string }> =
      psRow?.isEnabled && Array.isArray((psRow.config as Record<string, unknown>)?.power_slots)
        ? [...((psRow.config as Record<string, unknown>).power_slots as typeof powerSlots)].sort(
            (a, b) => (a.order ?? 0) - (b.order ?? 0)
          )
        : [];

    if (powerSlots.length > 0) {
      const positions = computeInterleavedPositions(weeklyCards.length, powerSlots.length);
      // Insert from the end so earlier indices don't shift
      for (let k = positions.length - 1; k >= 0; k--) {
        const ps = powerSlots[k];
        const insertIdx = positions[k] - 1; // convert 1-based → 0-based
        const cardBeforeIdx = insertIdx - 1;
        const nextWeeklyName = (weeklyCards[insertIdx] as Record<string, unknown>)?.name as string ?? "";
        const psTitle = (ps.title?.trim()) ? ps.title.trim() : `Power Slot ${k + 1}`;

        // Rewire the weekly card immediately before the power slot
        if (cardBeforeIdx >= 0 && weeklyCards[cardBeforeIdx]) {
          (weeklyCards[cardBeforeIdx] as Record<string, unknown>).next_presenter = psTitle;
        }
        // Splice in the power slot card
        weeklyCards.splice(insertIdx, 0, {
          __unit: "power_slot",
          title: psTitle,
          media_path: ps.media_path,
          media_type: ps.media_type,
          next_presenter: nextWeeklyName,
        } as Record<string, unknown>);
      }
    }

    slides["slide_46_weekly_presentation"] = { _cards: weeklyCards };

    // ── Referrals & Testimonials (15s timer + slips data) ──
    const latestRaw = await prisma.rawActivityData.findFirst({
      where: { chapterId, reportType: "MONTHLY", ...importedAtFilter },
      orderBy: { reportMonth: "desc" },
      select: { reportMonth: true },
    });

    const slipsMap = new Map<string, { referralsGiven: number; oneToOnes: number; ceus: number }>();
    if (latestRaw) {
      const rows = await prisma.rawActivityData.findMany({
        where: { chapterId, reportType: "MONTHLY", reportMonth: latestRaw.reportMonth, ...importedAtFilter },
        select: { memberId: true, rawRowData: true },
      });
      for (const row of rows) {
        const rawData = row.rawRowData as Record<string, unknown> | null;
        const slipsDraft = rawData?.slipsDraft as Record<string, number> | undefined;
        if (slipsDraft) {
          slipsMap.set(row.memberId, {
            referralsGiven: slipsDraft.referralsGiven ?? 0,
            oneToOnes: slipsDraft.oneToOnes ?? 0,
            ceus: slipsDraft.ceus ?? 0,
          });
        }
      }
    }

    const rtCards: Record<string, unknown>[] = [];
    for (let i = 0; i < weeklyMembers.length; i++) {
      const member = weeklyMembers[i];
      const profile = member?.profile;
      const approvedMedia = normalizeApprovedWeeklyMedia(profile ?? {});
      const approvedVideo = approvedMedia.video ? resolveUploadPath(approvedMedia.video) : "";
      const approvedPhotos = approvedMedia.photos.map(resolveUploadPath).filter(Boolean);
      const slips = member.id ? slipsMap.get(member.id) : undefined;
      // C8 (2026-05-03): no wrap-around — last slide gets no next_presenter.
      // Python's `if next_pres:` check then skips rendering the line entirely.
      const nextMember = weeklyMembers[i + 1] ?? null;
      const nextMemberName = nextMember ? fullName(nextMember) : "";
      const ringColor = member?.id ? ringColorByMemberId.get(member.id) ?? null : null;

      rtCards.push({
        member_id: member?.id ?? "",
        name: fullName(member),
        company: profile?.companyName || member?.company || "",
        business_type: resolveCategorySubtitle({
          presentingCategory: profile?.presentingCategory,
          bniCategory: profile?.bniCategory,
          memberCategory: member?.category,
        }),
        photo: resolvePhotoPath(profile?.memberPhotoUrl),
        photo_crop_x: profile?.photoCropX ?? null,
        photo_crop_y: profile?.photoCropY ?? null,
        photo_crop_zoom: profile?.photoCropZoom ?? null,
        company_logo: resolvePhotoPath(profile?.companyLogoUrl),
        video_path: approvedVideo,
        productServiceVideo: approvedVideo,
        productPhotos: approvedPhotos,
        timer: "15",
        show_timer: true,
        next_presenter: nextMemberName,
        referrals: slips ? String(slips.referralsGiven) : "\u2014",
        one_to_ones: slips ? String(slips.oneToOnes) : "\u2014",
        ceus: slips ? String(slips.ceus) : "\u2014",
        photo_ring_color: ringColor,
        membership_tenure_text: resolveTenureText(member, body.meetingDate),
      });
    }
    // ── C19: Fastest Finger First interleave into R&T cards ──
    // Load active FFF designations ordered by display order. Each gets their
    // own single_person slide (MEMBER_NAME mode: name + photo, no role text)
    // spliced evenly into the R&T card array using the same formula as C18.
    const fffAssignments = await prisma.chapterDesignation.findMany({
      where: {
        chapterId,
        roleDefinition: { slug: "fastest-finger-first" },
        member: { status: "ACTIVE" },
      },
      include: { member: { include: { profile: true } } },
      orderBy: { order: "asc" },
    });

    if (fffAssignments.length > 0) {
      const fffPositions = computeInterleavedPositions(rtCards.length, fffAssignments.length);
      // Insert from end so earlier indices don't shift
      for (let k = fffPositions.length - 1; k >= 0; k--) {
        const assignment = fffAssignments[k];
        const insertIdx = fffPositions[k] - 1; // convert 1-based → 0-based
        const cardBeforeIdx = insertIdx - 1;
        const nextRtName = (rtCards[insertIdx] as Record<string, unknown>)?.name as string ?? "";

        // Rewire the R&T card immediately before the FFF slide
        if (cardBeforeIdx >= 0 && rtCards[cardBeforeIdx]) {
          (rtCards[cardBeforeIdx] as Record<string, unknown>).next_presenter = "Fastest Finger First";
        }

        // Splice in the FFF card
        rtCards.splice(insertIdx, 0, {
          __unit: "fff",
          name: fullName(assignment.member),
          photo: resolvePhotoPath(assignment.member.profile?.memberPhotoUrl),
          title: "Fastest Finger First",
          next_presenter: nextRtName,
        } as unknown as Record<string, unknown>);
      }
    }

    slides["slide_66_referrals_testimonials"] = { _cards: rtCards };
  }

  // ── slide_58: previous-calendar-month PALMS referralsGiven sum (ACTIVE members) ──
  const prevMonth = previousCalendarMonth();

  const palmsRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: prevMonth,
      member: { status: "ACTIVE" },
      ...importedAtFilter,
    },
    select: { referralsGiven: true },
  });

  if (palmsRows.length > 0) {
    const totalReferrals = palmsRows.reduce((sum, r) => sum + r.referralsGiven, 0);
    slides["slide_58_referral_last_month"] = {
      title: "Referral Passed Last Month",
      value: String(totalReferrals),
    };
  }

  // ── Weekly stat sums (slides 83-86) — latest SLIPS_AUDIT snapshot per ACTIVE member ──
  const activeIds = (
    await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: { id: true },
    })
  ).map((m) => m.id);

  // Distinct+orderBy keeps one newest row per member. Loading full SLIPS_AUDIT
  // history for every ACTIVE member OOMs the Next worker on Kronos-sized chapters
  // (Cloudflare plain 502 on /api/ppt/auto-generate).
  const slipsRows =
    activeIds.length === 0
      ? []
      : await prisma.rawActivityData.findMany({
          where: {
            chapterId,
            reportType: "SLIPS_AUDIT",
            memberId: { in: activeIds },
            ...importedAtFilter,
          },
          orderBy: { importedAt: "desc" },
          distinct: ["memberId"],
          select: {
            memberId: true,
            referralsGiven: true,
            oneToOnes: true,
            visitorsInvited: true,
            tyfcbValue: true,
            importedAt: true,
          },
        });
  const latest = slipsRows;

  const inr = (n: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(n);

  if (latest.length > 0) {
    const total121 = latest.reduce((s, r) => s + r.oneToOnes, 0);
    const totalRef = latest.reduce((s, r) => s + r.referralsGiven, 0);
    const totalTyfcb = latest.reduce((s, r) => s + Number(r.tyfcbValue), 0);
    const totalVis = latest.reduce((s, r) => s + r.visitorsInvited, 0);

    // Slides 83/84/85 skip when the specific metric is 0. Slide 86 always emits
    // because visitors aren't in slip transactions (stay 0 until manually edited).
    if (total121 > 0) {
      slides["slide_83_121_this_week"] = {
        title: "Total Number of 1-2-1 This Week",
        value: String(total121),
        label: "",
      };
    }
    if (totalRef > 0) {
      slides["slide_84_referrals_this_week"] = {
        title: "Total Number of Referrals This Week",
        value: String(totalRef),
        label: "",
      };
    }
    if (totalTyfcb > 0) {
      slides["slide_85_tyfcb_this_week"] = {
        title: "Total Number of TYFCB This Week",
        value: inr(totalTyfcb),
        label: "",
      };
    }
    slides["slide_86_visitors_this_week"] = {
      title: "Total Number of Visitors This Week",
      value: String(totalVis),
      label: "",
    };
  }

  const trafficChapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      meetingDay: true,
      timezone: true,
      slipCutoffTimeOfDay: true,
    },
  });
  const latestMonth = trafficChapter
    ? {
        month: getCurrentPeriodMonth(
          new Date(),
          trafficChapter.meetingDay,
          trafficChapter.timezone,
          trafficChapter.slipCutoffTimeOfDay,
        ),
      }
    : null;

  if (!latestMonth) return generationWarnings;

  // TODO: When we extract card-building logic, reuse loadRulesBasedCounts from
  // ../rules-based-counts to guarantee health diagnostic matches generator output.

  // ── Champions of the Month — 4 auto-generated PALMS-based category slides ──
  // Source: previous calendar month PALMS, ACTIVE members only.
  // Categories: Most TYFCB, Most Referrals, Most 1-2-1s, Most Visitors.
  // Skip a category if the top value is 0. Ties: every tied winner is kept and
  // shown as a card; a category fills slides of up to 8 (hero, 2, 3, 4, 3+2,
  // 3+3, 4+3, 4+4) and starts a new slide only past 8. These champions are
  // rule-based, so the champions role's per-slide size and max-pages setting do
  // not apply to them (they only govern the assignment-based fallback below).
  const champRows = await prisma.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: prevMonth,
      member: { status: "ACTIVE" },
      ...importedAtFilter,
    },
    select: {
      memberId: true,
      referralsGiven: true,
      oneToOnes: true,
      visitorsInvited: true,
      tyfcbValue: true,
      member: {
        select: {
          firstName: true, lastName: true, company: true, category: true,
          profile: {
            select: {
              memberPhotoUrl: true, companyName: true, presentingCategory: true,
              bniCategory: true, displayFirstName: true, displayLastName: true,
            },
          },
        },
      },
    },
  });

  const categories: Array<{
    label: string;
    value: (r: (typeof champRows)[number]) => number;
  }> = [
    { label: "Most TYFCB", value: (r) => Number(r.tyfcbValue) },
    { label: "Most Referrals", value: (r) => r.referralsGiven },
    { label: "Most 1-2-1s", value: (r) => r.oneToOnes },
    { label: "Most Visitors", value: (r) => r.visitorsInvited },
  ];

  const championMapping = await prisma.roleSlideMapping.findFirst({
    where: { chapterId, slideId: "slide_37_champions" },
    select: { roleDefinition: { select: { maxPerSlide: true, maxSlidePages: true } } },
  });
  const championPlan = buildChampionPagePlan({
    palmsGroups: categories.map((category) => ({
      category: category.label,
      members: topByMetric(
        champRows.map((row) => ({
          memberId: row.memberId,
          value: category.value(row),
          member: row.member,
        })),
      ).map((winner) => ({
        id: winner.memberId,
        name: `${winner.member.firstName} ${winner.member.lastName}`.trim(),
        photo: resolvePhotoPath(winner.member.profile?.memberPhotoUrl),
        company: companyLine(winner.member, { leafOnly: true }),
        category: memberCategoryForCard(winner.member, { leafOnly: true }),
        value: winner.value,
      })),
    })),
    // Only the assignment-based fallback reads the role settings.
    maxPerSlide: championMapping?.roleDefinition.maxPerSlide,
    advisoryPageCap: championMapping?.roleDefinition.maxSlidePages,
    month: prevMonth,
  });

  if (!isEmptyDesignationSlide(slides, "slide_37_champions") && championPlan.source === "PALMS") {
    for (const key of Object.keys(slides)) {
      if (key === "slide_37_champions" || /^slide_37_champions__\d+$/.test(key)) {
        delete slides[key];
      }
    }
    for (const page of championPlan.pages) {
      slides[page.key] = {
        _template_key: "champions_auto",
        _champion_source: "PALMS",
        title: page.title,
        members: page.members,
      };
    }
  } else {
    // The existing designation generator has already made every fallback page
    // before this PALMS pass. Its page cap is advisory too: retain those
    // winners and persist the same warning shape when the fallback spans more
    // physical pages than configured.
    const designationPageCount = Object.keys(slides).filter(
      (key) => key === "slide_37_champions" || /^slide_37_champions__\d+$/.test(key),
    ).length;
    const configuredCapCandidate = championMapping?.roleDefinition.maxSlidePages;
    const configuredCap =
      typeof configuredCapCandidate === "number" &&
      Number.isSafeInteger(configuredCapCandidate) &&
      configuredCapCandidate > 0
        ? configuredCapCandidate
        : undefined;
    if (
      configuredCap !== undefined &&
      designationPageCount > configuredCap
    ) {
      generationWarnings.push({
        code: "CHAMPION_PAGE_CAP_EXCEEDED",
        slideKey: "slide_37_champions",
        configuredCap,
        requiredPages: designationPageCount,
      });
    }
  }

  // ── C20: Birthday Announcement — upcoming birthdays in meeting window ──
  // Window: day after meetingDate through chapter's next meeting day (inclusive).
  // Uses chapter.meetingDay to find the next occurrence. Returns null when no
  // birthdays fall in the window, which prevents the slide from appearing.
  const birthdayPages = await generateBirthdaySlides({
    chapterId,
    anchorDate: body.meetingDate ?? new Date().toISOString().slice(0, 10),
    prisma,
  });
  if (birthdayPages) {
    birthdayPages.forEach((page: { people: unknown[]; title: string }, i: number) => {
      const key = i === 0 ? "slide_03a_birthdays" : `slide_03a_birthdays__${i + 1}`;
      slides[key] = page as SlideData;
    });
  }

  await buildRecognitionSlides(slides, chapterId, latestMonth.month, cutoff);
  return generationWarnings;
}

export const RECOGNITION_SLIDE_KEYS = new Set([
  ...CLUB_TIERS.flatMap(tier => tier.slideKey ? [tier.slideKey] : []),
  "slide_21_green_smiley",
]);

// Shared recognition selection for generation and numbering. The designation
// pass owns empty-role omission; populated rules replace all role pages, while
// empty rules retain the active assignment fallback and its configured grid.
export async function buildRecognitionSlides(
  slides: Record<string, SlideData>, chapterId: string, currentMonth: string, cutoff?: Date,
): Promise<void> {
  const importedAtFilter = cutoff ? { importedAt: { lt: cutoff } } : {};
  // Green Smiley requires GREEN in three previous consecutive calendar months.
  const greenGenerated = await buildConsecutiveGreenSlide(slides, chapterId, currentMonth, {
    slideKey: "slide_21_green_smiley",
    requiredMonths: 3,
  });
  if (!greenGenerated) await rebuildRecognitionFallback(slides, chapterId, "slide_21_green_smiley");

  // ── Club Tiers (Silver/Gold/Vilfredo/Diamond) from lifetime sponsor data ──
  // Read lifetimeSponsorships from rawRowData of the latest RawActivityData per member
  const latestRawData = await prisma.rawActivityData.findMany({
    where: { chapterId, reportMonth: currentMonth, reportType: "MONTHLY", member: { status: "ACTIVE" }, ...importedAtFilter },
    select: {
      memberId: true,
      rawRowData: true,
      member: {
        select: {
          id: true,
          status: true,
          firstName: true, lastName: true, company: true, category: true,
          profile: { select: {
            memberPhotoUrl: true, photoCropX: true, photoCropY: true, photoCropZoom: true,
            companyName: true, presentingCategory: true, bniCategory: true,
            displayFirstName: true, displayLastName: true
          } },
        },
      },
    },
  });

  type ClubMember = {
    memberId: string;
    name: string;
    count: number;
    photo: string;
    photo_crop_x?: number | null;
    photo_crop_y?: number | null;
    photo_crop_zoom?: number | null;
  };

  // Build lifetime count per member
  const memberLifetimeCounts: ClubMember[] = [];

  for (const row of latestRawData) {
    if (!row.member || (row.member.status && row.member.status !== "ACTIVE")) continue;
    const rawData = row.rawRowData as Record<string, unknown> | null;
    const lifetime = parseLifetimeSponsorships(rawData?.lifetimeSponsorships);
    if (lifetime === null || !classifyClubTier(lifetime)) continue;

    memberLifetimeCounts.push({
      memberId: row.memberId,
      name: fullName(row.member).trim(),
      count: lifetime,
      photo: resolvePhotoPath(row.member.profile?.memberPhotoUrl),
      photo_crop_x: row.member.profile?.photoCropX ?? null,
      photo_crop_y: row.member.profile?.photoCropY ?? null,
      photo_crop_zoom: row.member.profile?.photoCropZoom ?? null,
    });
  }

  // Assign each member to their HIGHEST tier only
  const tierMembers = new Map<string, ClubMember[]>();

  for (const member of memberLifetimeCounts) {
    const tier = classifyClubTier(member.count);
    if (!tier) continue;
    const membersInTier = tierMembers.get(tier.key) ?? [];
    membersInTier.push(member);
    tierMembers.set(tier.key, membersInTier);
  }

  // Emit one slide per populated tier, keyed by the Python-side slide ID.
  // Empty tiers keep only their ACTIVE designation fallback, when present.
  for (const tier of CLUB_TIERS) {
    if (tier.slideKey && isEmptyDesignationSlide(slides, tier.slideKey)) continue;
    const tierMembersList = tierMembers.get(tier.key);
    if (!tierMembersList || tierMembersList.length === 0) {
      if (tier.slideKey) await rebuildRecognitionFallback(slides, chapterId, tier.slideKey);
      continue;
    }
    if (!tier.slideKey) {
      console.warn(
        `[ppt/rules-based] ${tierMembersList.length} member(s) qualify for "${tier.label}" ` +
          `but no Python slide config exists — add one in ppt-service/meeting_config.py to render.`
      );
      continue;
    }
    clearRecognitionPages(slides, tier.slideKey);
    const sortedPeople = tierMembersList
      .sort(compareRecognitionMembers)
      .map((member) => ({
        name: member.name,
        photo: member.photo,
        ...(member.photo_crop_x != null ? { photo_crop_x: member.photo_crop_x } : {}),
        ...(member.photo_crop_y != null ? { photo_crop_y: member.photo_crop_y } : {}),
        ...(member.photo_crop_zoom != null ? { photo_crop_zoom: member.photo_crop_zoom } : {}),
      }));
    slides[tier.slideKey] = {
      title: tier.renderTitle,
      _template_key: "multi_person",
      roleDisplayMode: "MEMBER_NAME",
      memberFields: { role: false, category: false, company: false },
      people: sortedPeople,
      memberCardFacts: sortedPeople.map(() => ({ assignment: "", category: "", company: "" })),
    };
  }
}

async function buildConsecutiveGreenSlide(
  slides: Record<string, SlideData>,
  chapterId: string,
  currentMonth: string,
  opts: { slideKey: string; requiredMonths: number }
): Promise<boolean> {
  if (isEmptyDesignationSlide(slides, opts.slideKey)) return false;
  const expectedMonths = previousCalendarMonths(currentMonth, opts.requiredMonths);
  const previousMonths = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { in: expectedMonths } },
    select: { month: true },
    distinct: ["month"],
    orderBy: { month: "desc" },
  });
  const availableMonths = new Set(previousMonths.map((row) => row.month));
  const missingMonths = expectedMonths.filter((month) => !availableMonths.has(month));
  if (missingMonths.length > 0) {
    console.warn(`[ppt] green smiley skipped: no scores for ${missingMonths.join(", ")}`);
    return false;
  }

  const greenRows = await prisma.monthlyScore.findMany({
    where: { chapterId, month: { in: expectedMonths }, colorStatus: "GREEN", member: { status: "ACTIVE" } },
    select: {
      memberId: true,
      totalScore: true,
      member: {
        select: {
          id: true,
          status: true,
          firstName: true, lastName: true, company: true, category: true,
          profile: {
            select: {
              memberPhotoUrl: true, photoCropX: true, photoCropY: true, photoCropZoom: true,
              companyName: true, presentingCategory: true,
              bniCategory: true, displayFirstName: true, displayLastName: true,
            },
          },
        },
      },
    },
  });

  const activeGreenRows = greenRows.filter((r) => !r.member?.status || r.member.status === "ACTIVE");
  const qualifying = filterConsecutiveGreenMembers(
    activeGreenRows.map((r) => ({
      memberId: r.memberId,
      totalScore: r.totalScore,
      member: r.member,
    })),
    opts.requiredMonths
  );
  if (qualifying.length === 0) return false;

  // Alphabetize the whole group by exactly the name printed on its card.
  qualifying.sort((left, right) => compareRecognitionMembers(
    { memberId: left.memberId, name: fullName(left.member).trim() },
    { memberId: right.memberId, name: fullName(right.member).trim() },
  ));

  clearRecognitionPages(slides, opts.slideKey);
  const sortedGreenPeople = qualifying.map((q) => ({
    name: fullName(q.member).trim(),
    photo: resolvePhotoPath(q.member.profile?.memberPhotoUrl),
    ...(q.member.profile?.photoCropX != null ? { photo_crop_x: q.member.profile.photoCropX } : {}),
    ...(q.member.profile?.photoCropY != null ? { photo_crop_y: q.member.profile.photoCropY } : {}),
    ...(q.member.profile?.photoCropZoom != null ? { photo_crop_zoom: q.member.profile.photoCropZoom } : {}),
  }));
  slides[opts.slideKey] = {
    title: "Green Smiley Members",
    _template_key: "multi_person",
    roleDisplayMode: "MEMBER_NAME",
    memberFields: { role: false, category: false, company: false },
    people: sortedGreenPeople,
    memberCardFacts: sortedGreenPeople.map(() => ({ assignment: "", category: "", company: "" })),
  };
  return true;
}
