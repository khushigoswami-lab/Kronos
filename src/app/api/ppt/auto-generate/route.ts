import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { prisma } from "@/lib/prisma";
import {
  buildDesignationSlides,
  buildRulesBasedSlides,
  buildDataDrivenSlides,
  resolvePhotoPath,
  fullName,
  normalizeName,
} from "@/lib/ppt";
import type { SlideData, MemberForSlide } from "@/lib/ppt";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

/**
 * Recursively walk a JSON value; rewrite any string starting with /uploads/
 * or /member-photos/ to an absolute filesystem path so Python can open it.
 * Mirrors resolveAssetPaths in /api/ppt/route.ts.
 */
function resolveAssetPathsDeep(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.startsWith("/uploads/") || value.startsWith("/member-photos/")) {
      return path.join(process.cwd(), "public", value);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(resolveAssetPathsDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveAssetPathsDeep(v);
    }
    return out;
  }
  return value;
}

/** Use the first active chapter — single-chapter deployment */
async function getChapterId(): Promise<string> {
  const chapter = await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, select: { id: true } });
  return chapter?.id ?? "default";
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
    const chapterId = await getChapterId();

    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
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
        where: { month: latestMonth.month },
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

    // Re-order members by seating arrangement if available
    const seatingOrder = await loadSeatingOrder();
    let orderedMembers = members;
    const unmatchedSeats: string[] = [];

    if (seatingOrder) {
      const membersByNorm = new Map(
        members.map((m) => [normalizeName(`${m.firstName} ${m.lastName}`), m])
      );
      const ordered: typeof members = [];
      const matched = new Set<string>();
      for (const seatName of seatingOrder) {
        const member = membersByNorm.get(normalizeName(seatName));
        if (member) {
          const fn = `${member.firstName} ${member.lastName}`;
          if (!matched.has(fn)) {
            ordered.push(member);
            matched.add(fn);
          }
        } else {
          unmatchedSeats.push(seatName);
        }
      }
      for (const m of members) {
        const fn = `${m.firstName} ${m.lastName}`;
        if (!matched.has(fn)) ordered.push(m);
      }
      orderedMembers = ordered;
    }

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
      seatingOrder: seatingOrder ? true : false,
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
    const chapterId = await getChapterId();

    // Fetch all active members with profile data
    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: MEMBER_SELECT,
    });

    // Build slides using generators
    const slides: Record<string, SlideData> = {};

    // 1. Designation-based slides (roles → people on slides)
    const autoFilledRoles = await buildDesignationSlides(slides, chapterId);

    // 2. Rules-based slides (weekly presentation, champions, green smiley, clubs)
    await buildRulesBasedSlides(slides, chapterId, members as MemberForSlide[], body);

    // 3. Data-driven slides (welcome, referrals, stats)
    await buildDataDrivenSlides(slides, members as MemberForSlide[], body, chapterId);

    // 3.5. Per-slide content from SlideDefinition.config — set via the slide-manager
    //      "Edit Content" panel. Merges on top of generator output so user-saved
    //      values (e.g. National Anthem video_path, Code of Ethics body) win over
    //      empty defaults. body.slides (step 4) still overrides everything.
    const slideDefsWithContent = await prisma.slideDefinition.findMany({
      where: { chapterId, isEnabled: true },
      select: { slideKey: true, config: true },
    });
    for (const def of slideDefsWithContent) {
      const cfg = def.config;
      if (
        cfg &&
        typeof cfg === "object" &&
        !Array.isArray(cfg) &&
        Object.keys(cfg as Record<string, unknown>).length > 0
      ) {
        // Resolve any /uploads/... or /member-photos/... strings to absolute
        // filesystem paths so Python's os.path.exists() can find them.
        const resolved = resolveAssetPathsDeep(cfg) as Record<string, unknown>;
        slides[def.slideKey] = {
          ...(slides[def.slideKey] || {}),
          ...resolved,
        };
      }
    }

    // 4. Merge with any manual overrides from the request body
    const manualSlides = body.slides || {};
    for (const [slideId, data] of Object.entries(manualSlides)) {
      if (data && Object.keys(data as Record<string, unknown>).length > 0) {
        slides[slideId] = data as Record<string, unknown>;
      }
    }

    // Save meeting data
    const meetingData = { slides, enabled: body.enabled || {} };
    await fetch(`${PPT_SERVICE_URL}/meeting-data`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(meetingData),
    });

    // Generate the PPT
    const genRes = await fetch(`${PPT_SERVICE_URL}/generate-full`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(meetingData),
    });
    const genData = await genRes.json();

    if (genData.error) {
      return NextResponse.json({ error: genData.error }, { status: 500 });
    }

    return NextResponse.json({
      ...genData,
      downloadUrl: `/api/ppt/download?file=${genData.filename}`,
      slidesGenerated: genData.slides_count || Object.keys(slides).length,
      autoFilledRoles,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

/** Load seating order from DB if available */
async function loadSeatingOrder(): Promise<string[] | null> {
  try {
    const rows = await prisma.seatingArrangement.findMany({
      orderBy: { seat: "asc" },
      select: { memberName: true },
    });
    if (rows.length > 0) {
      return rows.map((r) => r.memberName);
    }
  } catch {
    // No seating data
  }
  return null;
}
