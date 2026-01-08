const XLSX = require('xlsx');

const files = [
  'Reports/Chapter_Summary_PALMS_Report_31-12-2025-3-37-PM.xls',
  'Reports/Chapter-Sponsor-Report_31-12-2025-3-46-PM.xls',
  'Reports/Slips_Audit_Report_31-12-2025_3-38_PM.xls'
];

files.forEach(file => {
  console.log('\n========================================');
  console.log('FILE:', file);
  console.log('========================================');

  try {
    const workbook = XLSX.readFile(file);
    console.log('Sheets:', workbook.SheetNames);

    workbook.SheetNames.forEach(sheetName => {
      const sheet = workbook.Sheets[sheetName];
      const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
      console.log(`\nSheet: ${sheetName} (Rows: ${range.e.r - range.s.r + 1}, Cols: ${range.e.c - range.s.c + 1})`);

      // Get first rows as JSON
      const json = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0 });
      console.log('First 10 rows:');
      json.slice(0, 10).forEach((row, i) => {
        const rowData = row.slice(0, 20).map(cell => {
          if (cell === undefined || cell === null) return '';
          return String(cell).substring(0, 25);
        });
        console.log(`  Row ${i}: ${rowData.join(' | ')}`);
      });
    });
  } catch (e) {
    console.log('Error:', e.message);
  }
});
