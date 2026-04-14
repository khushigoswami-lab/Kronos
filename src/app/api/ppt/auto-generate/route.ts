import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

/** Normalize a name for matching: dots→spaces, collapse whitespace, lowercase */
function normalizeName(name: string): string {
  return name.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
}

/**
 * Resolve a photo URL to an absolute filesystem path the ppt-service can open.
 * - Relative Next.js public paths (/uploads/...) → absolute path under public/
 * - Already-absolute paths (from ppt-service /upload endpoint) → unchanged
 * - Empty / nullish → empty string
 */
function resolvePhotoPath(photoUrl: string | null | undefined): string {
  if (!photoUrl) return "";
  if (photoUrl.startsWith("/uploads/") || photoUrl.startsWith("/member-photos/")) {
    return path.join(process.cwd(), "public", photoUrl);
  }
  return photoUrl;
}

/** Load seating order from DB if available, returns sorted member names or null */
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
    // No seating data — fall back to alphabetical
  }
  return null;
}

/** Use the first active chapter — single-chapter deployment */
async function getChapterId(): Promise<string> {
  const chapter = await prisma.chapter.findFirst({ where: { status: "ACTIVE" }, select: { id: true } });
  return chapter?.id ?? "default";
}

type SlideData = Record<string, unknown>;

function buildSlideData(
  templateKey: string,
  members: { firstName: string; lastName: string; company: string; category: string; profile: { memberPhotoUrl: string | null; companyLogoUrl?: string | null; companyName?: string | null; presentingCategory?: string | null; bniCategory?: string | null; productServiceVideo?: string | null } | null }[],
  roleName: string
): SlideData {
  const fullName = (m: { firstName: string; lastName: string }) => `${m.firstName} ${m.lastName}`;
  const photo = (m: { profile: { memberPhotoUrl: string | null } | null }) =>
    resolvePhotoPath(m.profile?.memberPhotoUrl);

  switch (templateKey) {
    case "single_person": {
      const m = members[0];
      return m ? { name: fullName(m), subtitle: roleName, photo: photo(m), no_title: "true" } : {};
    }
    case "multi_person": {
      return {
        title: roleName,
        people: members.map((m) => ({
          name: fullName(m),
          role: m.company || "",
          photo: photo(m),
        })),
      };
    }
    // Legacy templates — still supported for backward compat
    case "side_by_side": {
      const m = members[0];
      return m ? { name: fullName(m), subtitle: roleName, photo: photo(m) } : {};
    }
    case "grid": {
      return {
        title: roleName,
        people: members.map((m) => ({
          name: fullName(m),
          role: m.company || "",
          photo: photo(m),
        })),
      };
    }
    case "committee": {
      const rows: Record<string, string>[][] = [];
      for (let i = 0; i < members.length; i += 3) {
        rows.push(
          members.slice(i, i + 3).map((m) => ({
            name: fullName(m),
            role: "Committee Member",
            photo: photo(m),
          }))
        );
      }
      return { rows };
    }
    default:
      return {};
  }
}

// GET /api/ppt/auto-generate — preview what will be auto-filled
export async function GET() {
  try {
    const chapterId = await getChapterId();

    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: {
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
          },
        },
      },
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
        // Top scorer
        const top = scores[0];
        champions.push({
          category: "Highest Score",
          name: `${top.member.firstName} ${top.member.lastName}`,
          value: `${top.totalScore} pts`,
          memberId: top.memberId,
        });

        // Most referrals
        const topRef = [...scores].sort((a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek))[0];
        if (topRef && Number(topRef.referralsPerWeek) > 0) {
          champions.push({
            category: "Most Referrals",
            name: `${topRef.member.firstName} ${topRef.member.lastName}`,
            value: `${Number(topRef.referralsPerWeek).toFixed(1)}/week`,
            memberId: topRef.memberId,
          });
        }

        // Most visitors
        const topVis = [...scores].sort((a, b) => b.visitorCount - a.visitorCount)[0];
        if (topVis && topVis.visitorCount > 0) {
          champions.push({
            category: "Most Visitors",
            name: `${topVis.member.firstName} ${topVis.member.lastName}`,
            value: `${topVis.visitorCount} visitors`,
            memberId: topVis.memberId,
          });
        }

        // Best attendance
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
      // Get the 3 most recent months with scores (excluding current if partial)
      const recentMonths = await prisma.monthlyScore.findMany({
        where: { chapterId },
        select: { month: true },
        distinct: ["month"],
        orderBy: { month: "desc" },
        take: 3,
      });
      if (recentMonths.length < 3) return [];
      const monthList = recentMonths.map((m) => m.month);

      // Find members GREEN in ALL 3 months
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
      // Build normalized → member map for robust matching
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
      // Append members not found in seating arrangement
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
    const now = new Date();
    const meetingDate = body.meetingDate || `${now.getDate()} - ${now.toLocaleDateString("en-GB", { month: "long" })} - ${now.getFullYear()}`;

    const chapterId = await getChapterId();

    // Fetch all active members with profile data
    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: {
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
          },
        },
      },
    });

    const fullName = (m: { firstName: string; lastName: string }) => `${m.firstName} ${m.lastName}`;

    // Build slide data
    const slides: Record<string, Record<string, unknown>> = {};

    // Welcome slide
    slides["slide_01_welcome"] = { date: meetingDate };

    // Fetch designations with role definitions and slide mappings
    const roleDesignations = await prisma.chapterDesignation.findMany({
      where: { chapterId },
      include: {
        member: {
          select: {
            firstName: true, lastName: true, company: true, category: true,
            profile: { select: { memberPhotoUrl: true, companyLogoUrl: true, companyName: true, presentingCategory: true, bniCategory: true, productServiceVideo: true } },
          },
        },
        roleDefinition: {
          include: { slideMappings: { orderBy: { displayOrder: "asc" } } },
        },
      },
      orderBy: [{ roleDefinition: { displayOrder: "asc" } }, { isPrimary: "desc" }, { order: "asc" }],
    });

    // Group by role definition
    const byRoleDef = new Map<string, { role: typeof roleDesignations[0]["roleDefinition"]; members: typeof roleDesignations[0]["member"][] }>();
    for (const d of roleDesignations) {
      const key = d.roleDefinitionId;
      if (!byRoleDef.has(key)) {
        byRoleDef.set(key, { role: d.roleDefinition, members: [] });
      }
      byRoleDef.get(key)!.members.push(d.member);
    }

    // Build slides dynamically from mappings
    const autoFilledRoles: string[] = [];
    for (const [, { role, members: roleMembers }] of byRoleDef) {
      if (role.slideMappings.length > 0) {
        autoFilledRoles.push(role.name);
      }
      for (const mapping of role.slideMappings) {
        slides[mapping.slideId] = buildSlideData(mapping.slideTemplateKey, roleMembers, role.name);
      }
    }

    // Champions from scores
    const latestMonth = await prisma.monthlyScore.findFirst({
      orderBy: { month: "desc" },
      select: { month: true },
    });

    if (latestMonth) {
      const scores = await prisma.monthlyScore.findMany({
        where: { month: latestMonth.month },
        include: { member: { select: { firstName: true, lastName: true } } },
        orderBy: { totalScore: "desc" },
      });

      if (scores.length > 0) {
        const championCards: Record<string, string>[] = [];

        // Top scorer
        const top = scores[0];
        championCards.push({
          name: `${top.member.firstName} ${top.member.lastName}`,
          achievement: "Highest Score",
          value: `${top.totalScore} pts`,
          photo: "",
        });

        // Most referrals
        const topRef = [...scores].sort((a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek))[0];
        if (topRef && Number(topRef.referralsPerWeek) > 0) {
          championCards.push({
            name: `${topRef.member.firstName} ${topRef.member.lastName}`,
            achievement: "Most Referrals",
            value: `${Number(topRef.referralsPerWeek).toFixed(1)}/week`,
            photo: "",
          });
        }

        if (championCards.length > 0) {
          slides["slide_37_champions"] = { _cards: championCards };
        }
      }

      // Green smiley members — GREEN in all 3 previous months
      const prev3Months = await prisma.monthlyScore.findMany({
        where: { chapterId },
        select: { month: true },
        distinct: ["month"],
        orderBy: { month: "desc" },
        take: 3,
      });
      if (prev3Months.length === 3) {
        const monthList = prev3Months.map((m) => m.month);
        const greenAll = await prisma.monthlyScore.findMany({
          where: { month: { in: monthList }, colorStatus: "GREEN", chapterId },
          select: { memberId: true, totalScore: true,
                    member: { select: { firstName: true, lastName: true } } },
        });
        const countMap = new Map<string, { count: number; score: number; member: { firstName: string; lastName: string } }>();
        for (const s of greenAll) {
          const e = countMap.get(s.memberId) || { count: 0, score: 0, member: s.member };
          e.count++;
          e.score = Math.max(e.score, s.totalScore);
          countMap.set(s.memberId, e);
        }
        const greenMembers = [...countMap.entries()]
          .filter(([, v]) => v.count === 3)
          .sort((a, b) => b[1].score - a[1].score);

        if (greenMembers.length > 0) {
          slides["slide_21_green_smiley"] = {
            people: greenMembers.map(([, v]) => ({
              name: `${v.member.firstName} ${v.member.lastName}`,
              role: `Score: ${v.score}`,
              photo: "",
            })),
          };
        }
      }
    }



    // ── Weekly Presentation slides — one per member ──
    // Priority: 1) explicit weeklyMembers from request, 2) seating arrangement, 3) alphabetical
    const seatingOrder = await loadSeatingOrder();
    let weeklyMemberNames: string[];

    if (body.weeklyMembers && body.weeklyMembers.length > 0) {
      weeklyMemberNames = body.weeklyMembers;
    } else if (seatingOrder) {
      // Match seating names to DB members using normalized comparison
      const membersByNorm = new Map(members.map((m) => [normalizeName(fullName(m)), fullName(m)]));
      const ordered: string[] = [];
      const matched = new Set<string>();
      for (const seatName of seatingOrder) {
        const dbName = membersByNorm.get(normalizeName(seatName));
        if (dbName && !matched.has(dbName)) {
          ordered.push(dbName);
          matched.add(dbName);
        }
      }
      // Append any members not in seating file
      for (const m of members) {
        const fn = fullName(m);
        if (!matched.has(fn)) ordered.push(fn);
      }
      weeklyMemberNames = ordered;
    } else {
      weeklyMemberNames = members.map((m) => fullName(m));
    }

    if (weeklyMemberNames.length > 0) {
      const weeklyCards: Record<string, string>[] = [];

      for (let i = 0; i < weeklyMemberNames.length; i++) {
        const memberName = weeklyMemberNames[i];
        const member = members.find(
          (m) => fullName(m) === memberName
        );
        const profile = member?.profile;

        const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];

        weeklyCards.push({
          name: memberName,
          company: profile?.companyName || member?.company || "",
          business_type: profile?.presentingCategory || member?.category || "",
          photo: resolvePhotoPath(profile?.memberPhotoUrl),
          company_logo: resolvePhotoPath(profile?.companyLogoUrl),
          video_path: profile?.productServiceVideo || "",
          timer: "30",
          next_presenter: nextMemberName,
        });
      }

      slides["slide_46_weekly_presentation"] = {
        _cards: weeklyCards,
      };

      // ── Referrals & Testimonials slides — same members, 15s timer ──
      // Fetch this week's stats from slipsDraft inside MONTHLY rawRowData
      const latestMonth = await prisma.rawActivityData.findFirst({
        where: { reportType: "MONTHLY" },
        orderBy: { reportMonth: "desc" },
        select: { reportMonth: true },
      });

      const slipsMap = new Map<string, { referralsGiven: number; oneToOnes: number; ceus: number }>();
      if (latestMonth) {
        const rows = await prisma.rawActivityData.findMany({
          where: { reportType: "MONTHLY", reportMonth: latestMonth.reportMonth },
          select: {
            memberId: true,
            rawRowData: true,
            member: { select: { firstName: true, lastName: true } },
          },
        });
        for (const row of rows) {
          const rawData = row.rawRowData as Record<string, unknown> | null;
          const slipsDraft = rawData?.slipsDraft as Record<string, number> | undefined;
          if (slipsDraft) {
            const name = `${row.member.firstName} ${row.member.lastName}`;
            slipsMap.set(normalizeName(name), {
              referralsGiven: slipsDraft.referralsGiven ?? 0,
              oneToOnes: slipsDraft.oneToOnes ?? 0,
              ceus: slipsDraft.ceus ?? 0,
            });
          }
        }
      }

      const rtCards: Record<string, string>[] = [];

      for (let i = 0; i < weeklyMemberNames.length; i++) {
        const memberName = weeklyMemberNames[i];
        const member = members.find((m) => fullName(m) === memberName);
        const profile = member?.profile;
        const slips = slipsMap.get(normalizeName(memberName));

        const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];

        rtCards.push({
          name: memberName,
          company: profile?.companyName || member?.company || "",
          business_type: profile?.presentingCategory || member?.category || "",
          photo: resolvePhotoPath(profile?.memberPhotoUrl),
          company_logo: resolvePhotoPath(profile?.companyLogoUrl),
          video_path: profile?.productServiceVideo || "",
          timer: "15",
          next_presenter: nextMemberName,
          referrals: slips ? String(slips.referralsGiven) : "—",
          one_to_ones: slips ? String(slips.oneToOnes) : "—",
          ceus: slips ? String(slips.ceus) : "—",
        });
      }

      slides["slide_66_referrals_testimonials"] = {
        _cards: rtCards,
      };
    }

    // ── Auto-fill VP Report and Weekly Stats from scores ──
    if (latestMonth) {
      const allScores = await prisma.monthlyScore.findMany({
        where: { month: latestMonth.month },
        include: { member: { select: { firstName: true, lastName: true, status: true } } },
      });
      const activeScores = allScores.filter((s) => s.member.status === "ACTIVE");
      const total = activeScores.length;

      if (total > 0) {
        const totalRef = activeScores.reduce((sum, s) => sum + Number(s.referralsPerWeek || 0), 0);
        const totalTyfcb = activeScores.reduce((sum, s) => sum + Number(s.tyfcbRatio || 0), 0);
        const totalVis = activeScores.reduce((sum, s) => sum + (s.visitorCount || 0), 0);
        const total121 = activeScores.reduce((sum, s) => sum + Number(s.oneToOnePerWeek || 0), 0);
        const greenCt = activeScores.filter((s) => s.colorStatus === "GREEN").length;
        const totalSp = activeScores.reduce((sum, s) => sum + (s.sponsorCount || 0), 0);

        // VP Report slides
        slides["slide_53_referral_stats"] = {
          stats: [
            { value: totalRef.toFixed(1), label: "Total Referrals/Week" },
            { value: (totalRef / total).toFixed(2), label: "Avg Referrals/Member" },
            { value: String(total), label: "Active Members" },
          ],
        };
        slides["slide_54_tyfcb_stats"] = {
          stats: [
            { value: totalTyfcb.toFixed(1), label: "Total TYFCB Ratio" },
            { value: (totalTyfcb / total).toFixed(2), label: "Avg TYFCB/Member" },
          ],
        };
        slides["slide_57_total_visitors"] = {
          stats: [
            { value: String(totalVis), label: "Total Visitors" },
            { value: (totalVis / total).toFixed(1), label: "Avg Visitors/Member" },
          ],
        };
        slides["slide_58_referral_last_month"] = {
          stats: [
            { value: totalRef.toFixed(0), label: "Referrals Passed" },
            { value: String(total), label: "Active Members" },
          ],
        };

        // Weekly Stats slides
        slides["slide_83_121_this_week"] = {
          stats: [
            { value: total121.toFixed(0), label: "Total 1-2-1s" },
            { value: (total121 / total).toFixed(1), label: "Per Member" },
          ],
        };
        slides["slide_84_referrals_this_week"] = {
          stats: [
            { value: totalRef.toFixed(0), label: "Total Referrals" },
            { value: (totalRef / total).toFixed(1), label: "Per Member" },
          ],
        };
        slides["slide_85_tyfcb_this_week"] = {
          stats: [{ value: totalTyfcb.toFixed(0), label: "Total TYFCB" }],
        };
        slides["slide_86_visitors_this_week"] = {
          stats: [{ value: String(totalVis), label: "Total Visitors" }],
        };
        slides["slide_87_membership_this_week"] = {
          stats: [
            { value: String(total), label: "Active Members" },
            { value: String(greenCt), label: "Green Members" },
            { value: String(totalSp), label: "Sponsors" },
          ],
        };
      }
    }

    // Merge with any manual overrides from the request body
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
