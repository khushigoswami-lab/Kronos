import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

/** Load seating order from DB if available, returns sorted member names or null */
async function loadSeatingOrder(): Promise<string[] | null> {
  try {
    const rows = await prisma.seatingArrangement.findMany({
      where: { chapterId: "default" },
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

// Role → slide mapping
const ROLE_SLIDE_MAP: Record<string, string[]> = {
  President: [
    "slide_04_president_announcement_1",
    "slide_10_president_announcement_2",
    "slide_12_president",
    "slide_19_president_announcement_3",
    "slide_29_president_announcement_4",
    "slide_32_president_announcement_5",
    "slide_41_president_announcement_6",
    "slide_46_president_announcement_7",
    "slide_49_president_announcement_8",
  ],
  "Vice President": ["slide_13_vice_president"],
  "Secretary Treasurer": ["slide_16_secretary_treasurer"],
  LVH: ["slide_17_lvh"],
  "Visitor Host": ["slide_18_visitor_host_team"],
  "Membership Committee": ["slide_14_membership_committee", "slide_15_membership_committee_2"],
  "Extended LT": ["slide_20_extended_lt"],
  "Mentor Coordinator": ["slide_27_mentor_coordinator"],
  Mentor: ["slide_28_mentors"],
};

// GET /api/ppt/auto-generate — preview what will be auto-filled
export async function GET() {
  try {
    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        category: true,
      },
      orderBy: [{ firstName: "asc" }],
    });

    // Group members by role (without chapterRole field, all are "Member")
    const byRole: Record<string, typeof members> = {};
    for (const m of members) {
      const role = "Member";
      if (!byRole[role]) byRole[role] = [];
      byRole[role].push(m);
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

    // Green smiley members
    const greenMembers = latestMonth
      ? await prisma.monthlyScore.findMany({
          where: { month: latestMonth.month, colorStatus: "GREEN" },
          include: { member: { select: { firstName: true, lastName: true } } },
          orderBy: { totalScore: "desc" },
        })
      : [];

    // Re-order members by seating arrangement if available
    const seatingOrder = await loadSeatingOrder();
    let orderedMembers = members;

    if (seatingOrder) {
      const membersByName = new Map(
        members.map((m) => [`${m.firstName} ${m.lastName}`, m])
      );
      // Place members in seating order, then append any not in the seating file
      const ordered: typeof members = [];
      const matched = new Set<string>();
      for (const seatName of seatingOrder) {
        // Try exact match first, then case-insensitive
        let member = membersByName.get(seatName);
        if (!member) {
          const lower = seatName.toLowerCase();
          for (const [key, val] of membersByName) {
            if (key.toLowerCase() === lower) {
              member = val;
              break;
            }
          }
        }
        if (member) {
          const fullName = `${member.firstName} ${member.lastName}`;
          if (!matched.has(fullName)) {
            ordered.push(member);
            matched.add(fullName);
          }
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
      roleSlideMap: ROLE_SLIDE_MAP,
      seatingOrder: seatingOrder ? true : false,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

// POST /api/ppt/auto-generate — build slide data and generate PPT
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const meetingDate = body.meetingDate || new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

    // Fetch all active members with roles
    const members = await prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: {
        firstName: true,
        lastName: true,
        company: true,
        category: true,
      },
    });

    const byRole: Record<string, typeof members> = {};
    for (const m of members) {
      const role = "Member";
      if (!byRole[role]) byRole[role] = [];
      byRole[role].push(m);
    }

    const fullName = (m: { firstName: string; lastName: string }) => `${m.firstName} ${m.lastName}`;

    // Build slide data
    const slides: Record<string, Record<string, unknown>> = {};

    // Welcome slide
    slides["slide_01_welcome"] = { date: meetingDate };

    // President slides (single_person template)
    const president = byRole["President"]?.[0];
    if (president) {
      const presidentData = { name: fullName(president), photo: "" };
      for (const slideId of ROLE_SLIDE_MAP["President"]) {
        slides[slideId] = { ...presidentData };
      }
    }

    // VP
    const vp = byRole["Vice President"]?.[0];
    if (vp) {
      slides["slide_13_vice_president"] = { name: fullName(vp), photo: "" };
    }

    // Secretary Treasurer
    const st = byRole["Secretary Treasurer"]?.[0];
    if (st) {
      slides["slide_16_secretary_treasurer"] = { name: fullName(st), photo: "" };
    }

    // LVH
    const lvh = byRole["LVH"]?.[0];
    if (lvh) {
      slides["slide_17_lvh"] = { name: fullName(lvh), photo: "" };
    }

    // Visitor Host Team (grid template — people array)
    const visitorHosts = byRole["Visitor Host"] || [];
    if (visitorHosts.length > 0) {
      slides["slide_18_visitor_host_team"] = {
        people: visitorHosts.map((m) => ({
          name: fullName(m),
          role: "Visitor Host",
          photo: "",
        })),
      };
    }

    // Membership Committee (committee template — rows)
    const mc = byRole["Membership Committee"] || [];
    if (mc.length > 0) {
      const row1 = mc.slice(0, 3);
      const row2 = mc.slice(3, 5);
      slides["slide_14_membership_committee"] = {
        rows: [
          row1.map((m) => ({ name: fullName(m), role: "Committee Member", photo: "" })),
          row2.map((m) => ({ name: fullName(m), role: "Committee Member", photo: "" })),
        ],
      };
      // Overflow to second committee slide
      if (mc.length > 5) {
        const row3 = mc.slice(5, 8);
        const row4 = mc.slice(8, 10);
        slides["slide_15_membership_committee_2"] = {
          rows: [
            row3.map((m) => ({ name: fullName(m), role: "Committee Member", photo: "" })),
            row4.map((m) => ({ name: fullName(m), role: "Committee Member", photo: "" })),
          ],
        };
      }
    }

    // Extended LT (grid template)
    const elt = byRole["Extended LT"] || [];
    if (elt.length > 0) {
      slides["slide_20_extended_lt"] = {
        people: elt.map((m) => ({
          name: fullName(m),
          role: m.company || "",
          photo: "",
        })),
      };
    }

    // Mentor Coordinator
    const mentorCoord = byRole["Mentor Coordinator"]?.[0];
    if (mentorCoord) {
      slides["slide_27_mentor_coordinator"] = { name: fullName(mentorCoord), photo: "" };
    }

    // Mentors (grid template)
    const mentors = byRole["Mentor"] || [];
    if (mentors.length > 0) {
      slides["slide_28_mentors"] = {
        people: mentors.map((m) => ({
          name: fullName(m),
          role: m.company || "",
          photo: "",
        })),
      };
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
          slides["slide_42_champions"] = { _cards: championCards };
        }
      }

      // Green smiley members
      const greenScores = await prisma.monthlyScore.findMany({
        where: { month: latestMonth.month, colorStatus: "GREEN" },
        include: { member: { select: { firstName: true, lastName: true } } },
        orderBy: { totalScore: "desc" },
      });

      if (greenScores.length > 0) {
        slides["slide_26_green_smiley"] = {
          people: greenScores.map((s) => ({
            name: `${s.member.firstName} ${s.member.lastName}`,
            role: `Score: ${s.totalScore}`,
            photo: "",
          })),
        };
      }
    }

    // ── Per-member stats from Slips Draft (current week only: referrals, 1-2-1s, CEUs) ──
    {
      const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
      const rawActivityData = await prisma.rawActivityData.findMany({
        where: { reportMonth: currentMonth, reportType: "MONTHLY" },
        include: {
          member: {
            select: { firstName: true, lastName: true, company: true, category: true, status: true },
          },
        },
        orderBy: [{ member: { firstName: "asc" } }],
      });

      const activeData = rawActivityData.filter((r) => r.member.status === "ACTIVE");

      const memberStatsCards: Record<string, string>[] = activeData.map((r) => {
        // Extract slipsDraft from rawRowData
        const rawRow = r.rawRowData as Record<string, unknown> | null;
        const slipsDraft = rawRow?.slipsDraft as Record<string, number> | null;

        return {
          name: `${r.member.firstName} ${r.member.lastName}`,
          company: r.member.company || "",
          referrals: String(slipsDraft?.referralsGiven ?? 0),
          oneToOnes: String(slipsDraft?.oneToOnes ?? 0),
          ceus: String(slipsDraft?.ceus ?? 0),
          photo: "",
        };
      });

      if (memberStatsCards.length > 0) {
        slides["slide_53_member_stats"] = {
          _cards: memberStatsCards,
        };
      }
    }

    // ── Weekly Presentation slides — one per member ──
    // Priority: 1) explicit weeklyMembers from request, 2) seating arrangement, 3) alphabetical
    const seatingOrder = await loadSeatingOrder();
    let weeklyMemberNames: string[];

    if (body.weeklyMembers && body.weeklyMembers.length > 0) {
      weeklyMemberNames = body.weeklyMembers;
    } else if (seatingOrder) {
      // Match seating names to DB members (case-insensitive)
      const membersByName = new Map(members.map((m) => [fullName(m).toLowerCase(), fullName(m)]));
      const ordered: string[] = [];
      const matched = new Set<string>();
      for (const seatName of seatingOrder) {
        const dbName = membersByName.get(seatName.toLowerCase());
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

        const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];

        weeklyCards.push({
          name: memberName,
          company: member?.company || "",
          business_type: member?.category || "",
          photo: "",
          timer: "15",
          next_presenter: nextMemberName,
        });
      }

      slides["slide_52_weekly_presentation"] = {
        _cards: weeklyCards,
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
        const avgAtt = activeScores.reduce((sum, s) => sum + Number(s.attendanceRate || 0), 0) / total;
        const avgScore = activeScores.reduce((sum, s) => sum + s.totalScore, 0) / total;
        const greenCt = activeScores.filter((s) => s.colorStatus === "GREEN").length;
        const totalSp = activeScores.reduce((sum, s) => sum + (s.sponsorCount || 0), 0);

        // VP Report slides
        slides["slide_151_referral_stats"] = {
          stats: [
            { value: totalRef.toFixed(1), label: "Total Referrals/Week" },
            { value: (totalRef / total).toFixed(2), label: "Avg Referrals/Member" },
            { value: String(total), label: "Active Members" },
          ],
        };
        slides["slide_152_tyfcb_stats"] = {
          stats: [
            { value: totalTyfcb.toFixed(1), label: "Total TYFCB Ratio" },
            { value: (totalTyfcb / total).toFixed(2), label: "Avg TYFCB/Member" },
          ],
        };
        slides["slide_155_total_visitor"] = {
          stats: [
            { value: String(totalVis), label: "Total Visitors" },
            { value: (totalVis / total).toFixed(1), label: "Avg Visitors/Member" },
          ],
        };
        slides["slide_156_referral_last_month"] = {
          stats: [
            { value: totalRef.toFixed(0), label: "Referrals Passed" },
            { value: String(total), label: "Active Members" },
          ],
        };

        // Weekly Stats slides
        slides["slide_266_121_this_week"] = {
          stats: [
            { value: total121.toFixed(0), label: "Total 1-2-1s" },
            { value: (total121 / total).toFixed(1), label: "Per Member" },
          ],
        };
        slides["slide_267_referrals_this_week"] = {
          stats: [
            { value: totalRef.toFixed(0), label: "Total Referrals" },
            { value: (totalRef / total).toFixed(1), label: "Per Member" },
          ],
        };
        slides["slide_268_tyfcb_this_week"] = {
          stats: [{ value: totalTyfcb.toFixed(0), label: "Total TYFCB" }],
        };
        slides["slide_269_visitors_this_week"] = {
          stats: [{ value: String(totalVis), label: "Total Visitors" }],
        };
        slides["slide_270_membership_this_week"] = {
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
      slidesGenerated: Object.keys(slides).length,
      autoFilledRoles: Object.keys(byRole).filter((r) => r !== "Member"),
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
