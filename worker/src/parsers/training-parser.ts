/**
 * Parser for Member Training Report HTML (Member Success Program)
 *
 * Table structure (id="__bookmark_2"):
 * Row 1 (header): Member Name (colspan 2) | Event Date | Event Type | Role | Join Date | Phone | Email
 * Row 2 (header): Sort First | Sort Last
 * Data rows: Name (colspan 2, link) | Event Date | Event Type | Role | Join Date | Phone | Email (mailto link)
 *
 * IMPORTANT: Members appear multiple times (one row per MSP event).
 * We deduplicate by name, keeping the first occurrence (Join Date/Phone/Email are same across rows).
 *
 * We extract: Member Name, Join Date, Phone, Email
 */

export interface TrainingMember {
  name: string;
  joinDate: string;
  phone: string;
  email: string;
}

export function parseMemberTraining(html: string): TrainingMember[] {
  const memberMap = new Map<string, TrainingMember>();

  // Match data rows
  const rowRegex = /<tr[^>]*valign="top"[^>]*align="left"[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null) {
    const rowHtml = match[1];

    // Must have colspan="2" (member name cell)
    if (!rowHtml.includes('colspan="2"')) continue;

    // Extract cells
    const cells = extractCells(rowHtml);
    // Expected: Name, Event Date, Event Type, Role, Join Date, Phone, Email
    if (cells.length < 7) continue;

    const name = cleanText(cells[0]);
    // cells[1] = Event Date (not needed)
    // cells[2] = Event Type (not needed)
    // cells[3] = Role (not needed)
    const joinDate = cleanText(cells[4]);
    const phone = cleanText(cells[5]);
    const email = extractEmail(cells[6], rowHtml);

    // Deduplicate: keep first occurrence per member name
    if (name && !memberMap.has(name)) {
      memberMap.set(name, { name, joinDate, phone, email });
    }
  }

  return Array.from(memberMap.values());
}

function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  let tdMatch: RegExpExecArray | null;

  while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
    const cellHtml = tdMatch[1];
    cells.push(stripHtml(cellHtml));
  }

  return cells;
}

function stripHtml(html: string): string {
  // Get text from <a> tag first (for name links)
  const linkMatch = html.match(/<a[^>]*>([^<]*)<\/a>/i);
  if (linkMatch) return linkMatch[1].trim();

  // Strip all tags
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#\d+;/g, "")
    .trim();
}

function extractEmail(cellText: string, fullRowHtml: string): string {
  // Try to get email from mailto link in the full row
  const mailtoMatch = fullRowHtml.match(/mailto:([^"]+)"/i);
  if (mailtoMatch) return mailtoMatch[1].trim();

  // Fallback: use cell text
  return cellText.trim();
}

function cleanText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}
