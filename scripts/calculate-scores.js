const { PrismaClient, Prisma } = require('@prisma/client');

const prisma = new PrismaClient();

// Scoring thresholds from Go Green PDF
const SCORING_RULES = {
  attendance: {
    thresholds: [
      { minValue: 96, score: 10, color: 'GREEN' },
      { minValue: 88, score: 5, color: 'YELLOW' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 10
  },
  oneToOne: {
    thresholds: [
      { minValue: 1.0, score: 20, color: 'GREEN' },
      { minValue: 0.75, score: 15, color: 'GREEN' },
      { minValue: 0.5, score: 10, color: 'YELLOW' },
      { minValue: 0.25, score: 5, color: 'ORANGE' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 20
  },
  ceu: {
    thresholds: [
      { minValue: 0.5, score: 10, color: 'GREEN' },
      { minValue: 0.01, score: 5, color: 'YELLOW' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 10
  },
  referral: {
    thresholds: [
      { minValue: 1.25, score: 25, color: 'GREEN' },
      { minValue: 1.0, score: 20, color: 'GREEN' },
      { minValue: 0.75, score: 15, color: 'YELLOW' },
      { minValue: 0.5, score: 10, color: 'YELLOW' },
      { minValue: 0.25, score: 5, color: 'ORANGE' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 25
  },
  tyfcb: {
    thresholds: [
      { minValue: 30, score: 5, color: 'GREEN' },
      { minValue: 15, score: 4, color: 'YELLOW' },
      { minValue: 5, score: 3, color: 'YELLOW' },
      { minValue: 2, score: 2, color: 'ORANGE' },
      { minValue: 0.01, score: 1, color: 'ORANGE' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 5
  },
  visitor: {
    thresholds: [
      { minValue: 5, score: 25, color: 'GREEN' },
      { minValue: 4, score: 20, color: 'GREEN' },
      { minValue: 3, score: 15, color: 'YELLOW' },
      { minValue: 2, score: 10, color: 'YELLOW' },
      { minValue: 1, score: 5, color: 'ORANGE' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 25
  },
  sponsor: {
    thresholds: [
      { minValue: 1, score: 5, color: 'GREEN' },
      { minValue: 0, score: 0, color: 'RED' }
    ],
    maxScore: 5
  }
};

const TOTAL_SCORE_THRESHOLDS = [
  { minValue: 70, color: 'GREEN' },
  { minValue: 50, color: 'YELLOW' },
  { minValue: 30, color: 'ORANGE' },
  { minValue: 0, color: 'RED' }
];

function findThreshold(value, thresholds) {
  const sorted = [...thresholds].sort((a, b) => b.minValue - a.minValue);
  for (const t of sorted) {
    if (value >= t.minValue) {
      return t;
    }
  }
  return sorted[sorted.length - 1];
}

function getColorStatus(totalScore) {
  for (const t of TOTAL_SCORE_THRESHOLDS) {
    if (totalScore >= t.minValue) {
      return t.color;
    }
  }
  return 'RED';
}

async function getRolling6MonthData(memberId, targetMonth) {
  const [year, month] = targetMonth.split('-').map(Number);
  const months = [];

  for (let i = 0; i < 6; i++) {
    let m = month - i;
    let y = year;
    while (m <= 0) { m += 12; y--; }
    months.push(`${y}-${m.toString().padStart(2, '0')}`);
  }

  const data = await prisma.rawActivityData.findMany({
    where: { memberId, reportMonth: { in: months } }
  });

  return {
    visitorsInvited: data.reduce((sum, d) => sum + d.visitorsInvited, 0),
    tyfcbValue: data.reduce((sum, d) => sum + Number(d.tyfcbValue), 0),
    sponsorships: data.reduce((sum, d) => sum + d.sponsorships, 0)
  };
}

async function calculateMemberScore(memberId, targetMonth, chapterId, membershipFee) {
  const rawData = await prisma.rawActivityData.findFirst({
    where: { memberId, reportMonth: targetMonth }
  });

  if (!rawData) return null;

  const rollingData = await getRolling6MonthData(memberId, targetMonth);

  const attendanceRate = Number(rawData.attendanceRate);
  const attThreshold = findThreshold(attendanceRate, SCORING_RULES.attendance.thresholds);
  const attendanceScore = attThreshold.score;

  const oneToOnePerWeek = rawData.oneToOnes / rawData.weeksInPeriod;
  const o2oThreshold = findThreshold(oneToOnePerWeek, SCORING_RULES.oneToOne.thresholds);
  const oneToOneScore = o2oThreshold.score;

  const ceuPerWeek = Number(rawData.ceus) / rawData.weeksInPeriod;
  const ceuThreshold = findThreshold(ceuPerWeek, SCORING_RULES.ceu.thresholds);
  const ceuScore = ceuThreshold.score;

  const referralsPerWeek = rawData.referralsGiven / rawData.weeksInPeriod;
  const refThreshold = findThreshold(referralsPerWeek, SCORING_RULES.referral.thresholds);
  const referralScore = refThreshold.score;

  const tyfcbRatio = membershipFee > 0 ? rollingData.tyfcbValue / membershipFee : 0;
  const tyfcbThreshold = findThreshold(tyfcbRatio, SCORING_RULES.tyfcb.thresholds);
  const tyfcbScore = tyfcbThreshold.score;

  const visitorThreshold = findThreshold(rollingData.visitorsInvited, SCORING_RULES.visitor.thresholds);
  const visitorScore = visitorThreshold.score;

  const sponsorThreshold = findThreshold(rollingData.sponsorships, SCORING_RULES.sponsor.thresholds);
  const sponsorScore = sponsorThreshold.score;

  const totalScore = attendanceScore + oneToOneScore + ceuScore + referralScore + tyfcbScore + visitorScore + sponsorScore;
  const colorStatus = getColorStatus(totalScore);

  return {
    attendanceScore, attendanceRate,
    oneToOneScore, oneToOnePerWeek,
    ceuScore, ceuPerWeek,
    referralScore, referralsPerWeek,
    tyfcbScore, tyfcbRatio,
    visitorScore, visitorCount: rollingData.visitorsInvited,
    sponsorScore, sponsorCount: rollingData.sponsorships,
    totalScore, colorStatus
  };
}

async function main() {
  console.log('Calculating scores for Kronos chapter...');

  const chapter = await prisma.chapter.findUnique({ where: { slug: 'kronos' } });
  if (!chapter) {
    console.error('Chapter not found');
    return;
  }

  console.log('Chapter:', chapter.name, 'Membership Fee:', chapter.membershipFee);
  const membershipFee = Number(chapter.membershipFee);

  const activityMonths = await prisma.rawActivityData.findMany({
    where: { chapterId: chapter.id },
    select: { reportMonth: true },
    distinct: ['reportMonth'],
    orderBy: { reportMonth: 'asc' }
  });

  const months = activityMonths.map(a => a.reportMonth);
  console.log('Months with data:', months.join(', '));

  const members = await prisma.member.findMany({
    where: { chapterId: chapter.id, status: 'ACTIVE' }
  });
  console.log('Active members:', members.length);

  let totalScores = 0;
  let totalNoData = 0;

  for (const month of months) {
    console.log(`\nProcessing ${month}...`);
    let monthScores = 0;
    let monthNoData = 0;

    for (const member of members) {
      const result = await calculateMemberScore(member.id, month, chapter.id, membershipFee);

      if (result) {
        await prisma.monthlyScore.upsert({
          where: { memberId_month: { memberId: member.id, month } },
          update: {
            attendanceScore: result.attendanceScore,
            attendanceRate: new Prisma.Decimal(result.attendanceRate),
            oneToOneScore: result.oneToOneScore,
            oneToOnePerWeek: new Prisma.Decimal(result.oneToOnePerWeek),
            ceuScore: result.ceuScore,
            ceuPerWeek: new Prisma.Decimal(result.ceuPerWeek),
            referralScore: result.referralScore,
            referralsPerWeek: new Prisma.Decimal(result.referralsPerWeek),
            tyfcbScore: result.tyfcbScore,
            tyfcbRatio: new Prisma.Decimal(result.tyfcbRatio),
            visitorScore: result.visitorScore,
            visitorCount: result.visitorCount,
            sponsorScore: result.sponsorScore,
            sponsorCount: result.sponsorCount,
            totalScore: result.totalScore,
            colorStatus: result.colorStatus,
            calculatedAt: new Date(),
            scoringRulesVersion: '1.0'
          },
          create: {
            memberId: member.id,
            chapterId: chapter.id,
            month,
            attendanceScore: result.attendanceScore,
            attendanceRate: new Prisma.Decimal(result.attendanceRate),
            oneToOneScore: result.oneToOneScore,
            oneToOnePerWeek: new Prisma.Decimal(result.oneToOnePerWeek),
            ceuScore: result.ceuScore,
            ceuPerWeek: new Prisma.Decimal(result.ceuPerWeek),
            referralScore: result.referralScore,
            referralsPerWeek: new Prisma.Decimal(result.referralsPerWeek),
            tyfcbScore: result.tyfcbScore,
            tyfcbRatio: new Prisma.Decimal(result.tyfcbRatio),
            visitorScore: result.visitorScore,
            visitorCount: result.visitorCount,
            sponsorScore: result.sponsorScore,
            sponsorCount: result.sponsorCount,
            totalScore: result.totalScore,
            colorStatus: result.colorStatus,
            scoringRulesVersion: '1.0'
          }
        });
        monthScores++;
      } else {
        monthNoData++;
      }
    }

    console.log(`  Scores: ${monthScores}, No data: ${monthNoData}`);
    totalScores += monthScores;
    totalNoData += monthNoData;
  }

  console.log(`\nTotal scores calculated: ${totalScores}`);
  console.log(`Members without data: ${totalNoData}`);

  const scores = await prisma.monthlyScore.count({ where: { chapterId: chapter.id } });
  console.log(`Total scores in database: ${scores}`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
