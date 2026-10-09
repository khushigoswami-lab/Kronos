// Synthetic reports only: no member data or external PDF fixtures.
exports.sponsorWorkbook = function sponsorWorkbook() {
  const XLSX = require("xlsx");
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Sponsor Report"],
    ["Chapter:", "Fixture Chapter"],
    [], [], [], [], [],
    ["Sponsor First Name", "Sponsor Last Name", "Membered First Name", "Membered Last Name", "Application Date", "Total Members Sponsored"],
    ["Ada", "Fixture", "Test", "Recruit", "", 1],
  ]);
  XLSX.utils.book_append_sheet(book, sheet, "Sponsor");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" });
};

exports.palmsPdf = function palmsPdf() {
  const lines = [
    "PALMS Report",
    "Chapter: Fixture Chapter",
    "From: 01-10-2026",
    "To: 31-10-2026",
    "First Name Last Name P A L M S RGI RGO RRI RRO V 1-2-1 TYFCB CEU T",
    "Ada Fixture 4 0 1 0 0 2 3 4 5 6 7 800 9 0",
  ];
  const content = `BT /F1 8 Tf 40 750 Td 14 TL\n${lines.map((line) => `(${line}) Tj T*`).join("\n")}\nET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf).buffer;
};
