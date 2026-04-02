/**
 * Parser for Chapter Roster Report HTML
 *
 * Table structure (id="__bookmark_1"):
 * Row 1 (header): Member Name (colspan 2) | Classification | Company Name | Phone | Data shows last 90 days (colspan 6)
 * Row 2 (header): Sort First | Sort Last | G | R | V | 121 | L | Abs
 * Data rows: Name (colspan 2, with link) | Classification | Company Name | Phone | 6 numeric cols
 *
 * We extract: Member Name, Classification (BNI Category), Company Name, Phone
 */

export interface RosterMember {
  name: string;
  classification: string;
  company: string;
  phone: string;
}

export function parseChapterRoster(html: string): RosterMember[] {
  const members: RosterMember[] = [];

  // Match data rows: <tr> with <td colspan="2"> containing a member link
  const rowRegex = /<tr[^>]*valign="top"[^>]*align="left"[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null) {
    const rowHtml = match[1];

    // Must have colspan="2" td (member name cell)
    if (!rowHtml.includes('colspan="2"')) continue;

    // Extract all <td> cell contents (text inside <div> tags)
    const cells = extractCells(rowHtml);
    if (cells.length < 4) continue;

    // cells[0] = Member Name (from colspan="2" td)
    // cells[1] = Classification
    // cells[2] = Company Name
    // cells[3] = Phone
    const name = cleanText(cells[0]);
    const classification = cleanText(cells[1]);
    const company = cleanText(cells[2]);
    const phone = cleanText(cells[3]);

    if (name) {
      members.push({ name, classification, company, phone });
    }
  }

  return members;
}

function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  let tdMatch: RegExpExecArray | null;

  while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
    const cellHtml = tdMatch[1];
    // Get text from innermost content, stripping HTML tags
    const text = stripHtml(cellHtml);
    cells.push(text);
  }

  return cells;
}

function stripHtml(html: string): string {
  // First try to get text from <a> tag (for name links and mailto)
  const linkMatch = html.match(/<a[^>]*>([^<]*)<\/a>/i);
  if (linkMatch) return linkMatch[1].trim();

  // Otherwise strip all tags
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#\d+;/g, "")
    .trim();
}

function cleanText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}
