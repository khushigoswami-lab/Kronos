import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/ppt/stats — auto-calculate VP Report and Weekly Stats from MonthlyScore
export async function GET() {
  try {
    // Get latest month with data
    const latestScore = await prisma.monthlyScore.findFirst({
      orderBy: { month: "desc" },
      select: { month: true },
    });

    if (!latestScore) {
      return NextResponse.json({
        hasData: false,
        message: "No score data available",
        vpReport: {},
        weeklyStats: {},
      });
    }

    const month = latestScore.month;

    // Get all scores for the latest month
    const scores = await prisma.monthlyScore.findMany({
      where: { month },
      include: {
        member: {
          select: { firstName: true, lastName: true, status: true },
        },
      },
    });

    const activeScores = scores.filter((s) => s.member.status === "ACTIVE");
    const totalMembers = activeScores.length;

    if (totalMembers === 0) {
      return NextResponse.json({
        hasData: false,
        message: "No active member scores",
        vpReport: {},
        weeklyStats: {},
      });
    }

    // VP Report stats
    const totalReferrals = activeScores.reduce(
      (sum, s) => sum + Number(s.referralsPerWeek || 0),
      0
    );
    const totalTyfcb = activeScores.reduce(
      (sum, s) => sum + Number(s.tyfcbRatio || 0),
      0
    );
    const totalVisitors = activeScores.reduce(
      (sum, s) => sum + (s.visitorCount || 0),
      0
    );
    const totalOneToOnes = activeScores.reduce(
      (sum, s) => sum + Number(s.oneToOnePerWeek || 0),
      0
    );
    const avgAttendance =
      activeScores.reduce((sum, s) => sum + Number(s.attendanceRate || 0), 0) /
      totalMembers;
    const avgScore =
      activeScores.reduce((sum, s) => sum + s.totalScore, 0) / totalMembers;
    const greenCount = activeScores.filter((s) => s.colorStatus === "GREEN").length;
    const amberCount = activeScores.filter((s) => s.colorStatus === "AMBER").length;
    const redCount = activeScores.filter((s) => s.colorStatus === "RED").length;
    const totalSponsors = activeScores.reduce(
      (sum, s) => sum + (s.sponsorCount || 0),
      0
    );

    // Top performers
    const topReferrer = [...activeScores].sort(
      (a, b) => Number(b.referralsPerWeek) - Number(a.referralsPerWeek)
    )[0];
    const topVisitor = [...activeScores].sort(
      (a, b) => b.visitorCount - a.visitorCount
    )[0];
    const topScorer = [...activeScores].sort(
      (a, b) => b.totalScore - a.totalScore
    )[0];

    const vpReport = {
      month,
      totalMembers,
      referrals: [
        { value: totalReferrals.toFixed(1), label: "Total Referrals/Week" },
        { value: (totalReferrals / totalMembers).toFixed(2), label: "Avg Referrals/Member" },
        {
          value: topReferrer
            ? `${topReferrer.member.firstName} ${topReferrer.member.lastName}`
            : "—",
          label: "Top Referrer",
        },
      ],
      tyfcb: [
        { value: totalTyfcb.toFixed(1), label: "Total TYFCB Ratio" },
        { value: (totalTyfcb / totalMembers).toFixed(2), label: "Avg TYFCB/Member" },
      ],
      avgValue: [
        { value: avgScore.toFixed(1), label: "Average Score" },
        { value: `${(avgAttendance * 100).toFixed(0)}%`, label: "Avg Attendance" },
      ],
      totalVisitors: [
        { value: String(totalVisitors), label: "Total Visitors" },
        { value: (totalVisitors / totalMembers).toFixed(1), label: "Avg Visitors/Member" },
        {
          value: topVisitor
            ? `${topVisitor.member.firstName} ${topVisitor.member.lastName}`
            : "—",
          label: "Top Visitor Bringer",
        },
      ],
      referralsLastMonth: [
        { value: totalReferrals.toFixed(0), label: "Referrals Passed" },
        { value: String(totalMembers), label: "Active Members" },
      ],
    };

    const weeklyStats = {
      oneToOnes: [
        { value: totalOneToOnes.toFixed(0), label: "Total 1-2-1s" },
        { value: (totalOneToOnes / totalMembers).toFixed(1), label: "Per Member" },
      ],
      referrals: [
        { value: totalReferrals.toFixed(0), label: "Total Referrals" },
        { value: (totalReferrals / totalMembers).toFixed(1), label: "Per Member" },
      ],
      tyfcb: [
        { value: totalTyfcb.toFixed(0), label: "Total TYFCB" },
      ],
      visitors: [
        { value: String(totalVisitors), label: "Total Visitors" },
      ],
      membership: [
        { value: String(totalMembers), label: "Active Members" },
        { value: String(greenCount), label: "Green" },
        { value: String(amberCount), label: "Amber" },
        { value: String(redCount), label: "Red" },
      ],
      sponsors: [
        { value: String(totalSponsors), label: "Total Sponsors" },
      ],
    };

    return NextResponse.json({
      hasData: true,
      month,
      vpReport,
      weeklyStats,
      summary: {
        totalMembers,
        avgScore: avgScore.toFixed(1),
        greenCount,
        amberCount,
        redCount,
        totalReferrals: totalReferrals.toFixed(1),
        totalVisitors,
        totalSponsors,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
