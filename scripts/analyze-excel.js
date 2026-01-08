const XLSX = require('xlsx');

// Read PALMS Report
console.log('\n=== PALMS REPORT ANALYSIS ===\n');
const palmsWb = XLSX.readFile('Reports/Chapter_Summary_PALMS_Report_31-12-2025-3-37-PM.xls');
const palmsSheet = palmsWb.Sheets['Report'];
const palmsData = XLSX.utils.sheet_to_json(palmsSheet, { header: 1 });

// Find header row
console.log('Looking for header row...');
for (let i = 0; i < 15; i++) {
  const row = palmsData[i];
  if (row && row.some(c => String(c).includes('First Name'))) {
    console.log(`Header at row ${i}:`, row.filter(c => c).join(' | '));
  }
}

// Get sample data rows
console.log('\nSample data rows (rows 9-14):');
for (let i = 9; i < 15 && i < palmsData.length; i++) {
  const row = palmsData[i];
  if (row && row.length > 0) {
    console.log(`Row ${i}:`, row.map(c => c ?? '').join(' | '));
  }
}

// Count total data rows
const dataRows = palmsData.filter((row, i) => i >= 9 && row && row[0] && row[1]);
console.log(`\nTotal members in PALMS: ${dataRows.length}`);

// Read Sponsor Report
console.log('\n\n=== SPONSOR REPORT ANALYSIS ===\n');
const sponsorWb = XLSX.readFile('Reports/Chapter-Sponsor-Report_31-12-2025-3-46-PM.xls');
const sponsorSheet = sponsorWb.Sheets['Report'];
const sponsorData = XLSX.utils.sheet_to_json(sponsorSheet, { header: 1 });

// Find header row
for (let i = 0; i < 15; i++) {
  const row = sponsorData[i];
  if (row && row.some(c => String(c).includes('Sponsor'))) {
    console.log(`Header at row ${i}:`, row.filter(c => c).join(' | '));
    break;
  }
}

// Sample data
console.log('\nSample sponsor data (rows 8-12):');
for (let i = 8; i < 13 && i < sponsorData.length; i++) {
  const row = sponsorData[i];
  if (row && row.length > 0) {
    console.log(`Row ${i}:`, row.map(c => c ?? '').join(' | '));
  }
}

// Count sponsors
const sponsorRows = sponsorData.filter((row, i) => i >= 8 && row && row[0] && row[3]);
console.log(`\nTotal sponsor records: ${sponsorRows.length}`);

// Read Slips Audit
console.log('\n\n=== SLIPS AUDIT REPORT ANALYSIS ===\n');
const slipsWb = XLSX.readFile('Reports/Slips_Audit_Report_31-12-2025_3-38_PM.xls');
const slipsSheet = slipsWb.Sheets['Report'];
const slipsData = XLSX.utils.sheet_to_json(slipsSheet, { header: 1 });

// Find header row
for (let i = 0; i < 10; i++) {
  const row = slipsData[i];
  if (row && row.some(c => String(c).includes('Slip Type'))) {
    console.log(`Header at row ${i}:`, row.filter(c => c).join(' | '));
    break;
  }
}

// Sample data
console.log('\nSample slip data (rows 4-10):');
for (let i = 4; i < 11 && i < slipsData.length; i++) {
  const row = slipsData[i];
  if (row && row.length > 0) {
    console.log(`Row ${i}:`, row.map(c => c ?? '').join(' | '));
  }
}

// Count slip types
const slipRows = slipsData.filter((row, i) => i >= 4 && row && row[0]);
const slipTypes = {};
slipRows.forEach(row => {
  const type = row[3] || 'Unknown';
  slipTypes[type] = (slipTypes[type] || 0) + 1;
});
console.log('\nSlip types breakdown:', slipTypes);
