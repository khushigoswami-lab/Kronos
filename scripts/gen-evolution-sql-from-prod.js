// One-off: generate Evolution.csv → MonthlyScore SQL using a live snapshot of
// prod active members (id|firstName|lastName, pipe-separated) instead of a
// hardcoded UUID map. Reads prod members from /tmp/prod_members.csv.

const fs = require('fs');

const membersFile = process.argv[2] || '/tmp/prod_members.csv';
const csvFile = process.argv[3] || 'd:/Projects/GoGreen/Evolution.csv';
const chapterId = '612ceca3-d861-473f-981e-45e24f249c9b';

const monthMap = {
  'Oct-2025': '2025-10',
  'Nov-2025': '2025-11',
  'Dec-2025': '2025-12',
  'Jan-2026': '2026-01',
  'Feb-2026': '2026-02',
  'Mar-2026': '2026-03',
};

function normalize(name) {
  return name
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\bdr\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const prodLines = fs.readFileSync(membersFile, 'utf8').trim().split('\n');
const byNormalized = new Map();
for (const line of prodLines) {
  const [id, firstName, lastName] = line.split('|');
  if (!id) continue;
  const key = normalize(`${firstName} ${lastName}`);
  byNormalized.set(key, { id, firstName, lastName });
}

const csv = fs.readFileSync(csvFile, 'utf8');
const lines = csv.trim().split(/\r?\n/);
const header = lines[0].split(',').map((s) => s.trim());

function getColor(score) {
  if (score >= 70) return 'GREEN';
  if (score >= 50) return 'AMBER';
  if (score >= 30) return 'RED';
  return 'GREY';
}

const sqls = [];
let matched = 0;
const unmatched = [];

for (let i = 1; i < lines.length; i++) {
  const parts = lines[i].split(',');
  const rawName = parts[0].trim();
  if (!rawName || /average/i.test(rawName)) continue;

  const key = normalize(rawName);
  const member = byNormalized.get(key);
  if (!member) {
    unmatched.push(rawName);
    continue;
  }
  matched++;

  for (let j = 1; j < parts.length; j++) {
    const val = parts[j].trim();
    if (!val) continue;
    const score = parseInt(val, 10);
    if (Number.isNaN(score)) continue;
    const month = monthMap[header[j]];
    if (!month) continue;
    const color = getColor(score);
    sqls.push(
      `INSERT INTO "MonthlyScore" (id, "memberId", "chapterId", month, "totalScore", "colorStatus", "attendanceScore", "attendanceRate", "oneToOneScore", "oneToOnePerWeek", "ceuScore", "ceuPerWeek", "referralScore", "referralsPerWeek", "tyfcbScore", "tyfcbRatio", "visitorScore", "visitorCount", "sponsorScore", "sponsorCount", "scoringRulesVersion", "calculatedAt") VALUES (gen_random_uuid()::text, '${member.id}', '${chapterId}', '${month}', ${score}, '${color}', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'csv-import', NOW()) ON CONFLICT ("memberId", month) DO UPDATE SET "totalScore" = ${score}, "colorStatus" = '${color}', "scoringRulesVersion" = 'csv-import', "calculatedAt" = NOW();`
    );
  }
}

console.error(`Matched: ${matched}, Unmatched: ${unmatched.length}`);
if (unmatched.length > 0) console.error('Unmatched:', unmatched);
console.log(sqls.join('\n'));
