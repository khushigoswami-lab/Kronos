const XLSX = require('xlsx');

console.log('=== SLIPS AUDIT DEEP ANALYSIS ===\n');

const slipsWb = XLSX.readFile('Reports/Slips_Audit_Report_31-12-2025_3-38_PM.xls');
const slipsSheet = slipsWb.Sheets['Report'];
const slipsData = XLSX.utils.sheet_to_json(slipsSheet, { header: 1 });

// Header is at row 3
const headerRow = slipsData[3];
console.log('Header columns:');
headerRow.forEach((col, i) => {
  if (col) console.log(`  [${i}]: ${col}`);
});

// Analyze data rows (start at row 4)
console.log('\n--- Analyzing slip data ---\n');

const memberStats = {};
const slipRows = slipsData.slice(4).filter(row => row && row[0]);

slipRows.forEach(row => {
  const from = row[0]?.toString().trim();
  const to = row[1]?.toString().trim();
  const slipType = row[3]?.toString().trim();
  const insideOutside = row[5]?.toString().trim();
  const tyfcbAmount = parseFloat(row[6]) || 0;
  const ceuCredits = parseFloat(row[8]) || 0;

  // Track "from" person stats (giver)
  if (from) {
    if (!memberStats[from]) {
      memberStats[from] = {
        referralsGiven: 0,
        oneToOnes: 0,
        ceus: 0,
        tyfcbGiven: 0,
        visitorsInvited: 0
      };
    }

    if (slipType === 'Referral') {
      memberStats[from].referralsGiven++;
    } else if (slipType === 'One-to-One') {
      memberStats[from].oneToOnes++;
    } else if (slipType === 'CEU') {
      memberStats[from].ceus += ceuCredits || 1;
    }
  }

  // Track "to" person stats (receiver gets TYFCB)
  if (to && tyfcbAmount > 0) {
    if (!memberStats[to]) {
      memberStats[to] = {
        referralsGiven: 0,
        oneToOnes: 0,
        ceus: 0,
        tyfcbGiven: 0,
        visitorsInvited: 0
      };
    }
    memberStats[to].tyfcbGiven += tyfcbAmount;
  }
});

console.log('Members with activity in Slips Audit:');
const sortedMembers = Object.entries(memberStats)
  .sort((a, b) => (b[1].referralsGiven + b[1].oneToOnes) - (a[1].referralsGiven + a[1].oneToOnes))
  .slice(0, 15);

sortedMembers.forEach(([name, stats]) => {
  console.log(`  ${name}: Ref=${stats.referralsGiven}, 1-2-1=${stats.oneToOnes}, CEU=${stats.ceus}, TYFCB=${stats.tyfcbGiven}`);
});

console.log(`\nTotal unique members in Slips: ${Object.keys(memberStats).length}`);

// Check if names match with PALMS report
console.log('\n--- Cross-referencing with PALMS ---\n');
const palmsWb = XLSX.readFile('Reports/Chapter_Summary_PALMS_Report_31-12-2025-3-37-PM.xls');
const palmsSheet = palmsWb.Sheets['Report'];
const palmsData = XLSX.utils.sheet_to_json(palmsSheet, { header: 1 });

const palmsMembers = palmsData.slice(9).filter(row => row && row[0] && row[1]);
const palmsNames = palmsMembers.map(row => `${row[0]} ${row[1]}`.trim());

console.log('Sample PALMS member names:');
palmsNames.slice(0, 10).forEach(name => console.log(`  ${name}`));

// Check for matches
const slipsNames = Object.keys(memberStats);
const matched = slipsNames.filter(slipName => {
  const normalized = slipName.toLowerCase().replace(/\s+/g, ' ');
  return palmsNames.some(palmsName => palmsName.toLowerCase().replace(/\s+/g, ' ') === normalized);
});

console.log(`\nMatched between Slips and PALMS: ${matched.length} / ${slipsNames.length}`);

// Show unmatched for debugging
const unmatched = slipsNames.filter(name => !matched.includes(name)).slice(0, 10);
console.log('\nSample unmatched Slips names:', unmatched);
