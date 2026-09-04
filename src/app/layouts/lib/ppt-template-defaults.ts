import type { MasterLayoutDocument, LayoutElement } from "@/lib/ppt/master-layout";

export type PPTTemplateId =
  | "BNI_WELCOME_SLIDE_1"
  | "BNI_WELCOME_VISITORS_TABLE"
  | "BNI_WEEKLY_PRESENTATION"
  | "BNI_REFERRALS_TESTIMONIALS"
  | "BNI_SPEAKER_ROTATION"
  | "BNI_ANNUAL_INVESTMENT"
  | "BNI_INCLUSIONS_LIST"
  | "TITLE_SLIDE"
  | "TITLE_AND_CONTENT"
  | "SECTION_HEADER"
  | "TWO_CONTENT"
  | "COMPARISON"
  | "TITLE_ONLY"
  | "BLANK"
  | "CONTENT_WITH_CAPTION"
  | "PICTURE_WITH_CAPTION";

export type PPTTemplateDef = {
  id: PPTTemplateId;
  name: string;
  description: string;
  previewSvg: string;
};

export const PPT_TEMPLATES: PPTTemplateDef[] = [
  {
    id: "BNI_WELCOME_SLIDE_1",
    name: "BNI Welcome (Slide 1)",
    description: "Slide 1 of BNI Meeting: 'WELCOME TO', center chapter logo, and meeting date",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="0" y="0" width="160" height="10" fill="#c8102e"/>
      <rect x="0" y="80" width="160" height="10" fill="#222222"/>
      <rect x="45" y="16" width="70" height="6" rx="1" fill="#222222"/>
      <rect x="40" y="28" width="80" height="38" rx="3" fill="#c8102e"/>
      <rect x="45" y="70" width="70" height="5" rx="1" fill="#222222"/>`,
  },
  {
    id: "BNI_WELCOME_VISITORS_TABLE",
    name: "BNI Welcome Visitors (Table)",
    description: "Welcome visitors header with 3-column visitor list table",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="10" width="80" height="8" rx="1" fill="#c8102e"/>
      <rect x="15" y="24" width="130" height="48" rx="2" fill="#f8f8f8" stroke="#e2e8f0"/>
      <line x1="15" y1="36" x2="145" y2="36" stroke="#c8102e" stroke-width="2"/>`,
  },
  {
    id: "BNI_WEEKLY_PRESENTATION",
    name: "BNI Weekly Presentation",
    description: "Member photo, name, company & category with 30s countdown timer",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="40" y="8" width="80" height="6" rx="1" fill="#c8102e"/>
      <rect x="15" y="20" width="40" height="50" rx="3" fill="#cbd5e1"/>
      <rect x="60" y="22" width="60" height="8" rx="1" fill="#c8102e"/>
      <rect x="60" y="34" width="50" height="6" rx="1" fill="#222222"/>
      <rect x="60" y="44" width="65" height="8" rx="1" fill="#c8102e"/>
      <circle cx="130" cy="58" r="10" fill="#c8102e"/>`,
  },
  {
    id: "BNI_REFERRALS_TESTIMONIALS",
    name: "BNI Referrals & Testimonials",
    description: "Member details with 3 metric cards and 15s timer video",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="40" y="8" width="80" height="6" rx="1" fill="#c8102e"/>
      <rect x="15" y="20" width="38" height="48" rx="3" fill="#cbd5e1" stroke="#ff9800" stroke-width="2"/>
      <rect x="58" y="22" width="45" height="8" rx="1" fill="#c8102e"/>
      <rect x="58" y="34" width="40" height="6" rx="1" fill="#222222"/>
      <rect x="110" y="20" width="35" height="13" rx="2" fill="#f8f8f8" stroke="#e0e0e0"/>
      <rect x="110" y="36" width="35" height="13" rx="2" fill="#f8f8f8" stroke="#e0e0e0"/>
      <rect x="110" y="52" width="35" height="13" rx="2" fill="#f8f8f8" stroke="#e0e0e0"/>`,
  },
  {
    id: "BNI_SPEAKER_ROTATION",
    name: "BNI Speaker Rotation",
    description: "Upcoming 4-speaker schedule with crimson date pills",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="70" height="6" rx="1" fill="#c8102e"/>
      <rect x="20" y="20" width="50" height="8" rx="4" fill="#c8102e"/>
      <rect x="85" y="20" width="50" height="8" rx="4" fill="#c8102e"/>
      <rect x="20" y="44" width="50" height="8" rx="4" fill="#c8102e"/>
      <rect x="85" y="44" width="50" height="8" rx="4" fill="#c8102e"/>`,
  },
  {
    id: "BNI_ANNUAL_INVESTMENT",
    name: "BNI Annual Investment",
    description: "2 fee breakdown cards with rounded rectangles and headers",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="90" height="6" rx="1" fill="#c8102e"/>
      <rect x="12" y="20" width="65" height="50" rx="3" fill="#f8f8f8" stroke="#c8102e" stroke-width="1.5"/>
      <rect x="18" y="24" width="53" height="8" rx="2" fill="#c8102e"/>
      <rect x="83" y="20" width="65" height="50" rx="3" fill="#f8f8f8" stroke="#c8102e" stroke-width="1.5"/>
      <rect x="89" y="24" width="53" height="8" rx="2" fill="#c8102e"/>`,
  },
  {
    id: "BNI_INCLUSIONS_LIST",
    name: "BNI Inclusions List",
    description: "Red circular bullet markers with bold list items",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="90" height="6" rx="1" fill="#c8102e"/>
      <circle cx="20" cy="24" r="3" fill="#c8102e"/>
      <rect x="28" y="22" width="90" height="4" rx="1" fill="#222222"/>
      <circle cx="20" cy="34" r="3" fill="#c8102e"/>
      <rect x="28" y="32" width="80" height="4" rx="1" fill="#222222"/>
      <circle cx="20" cy="44" r="3" fill="#c8102e"/>
      <rect x="28" y="42" width="85" height="4" rx="1" fill="#222222"/>
      <circle cx="20" cy="54" r="3" fill="#c8102e"/>
      <rect x="28" y="52" width="75" height="4" rx="1" fill="#222222"/>`,
  },
  {
    id: "TITLE_SLIDE",
    name: "Title Slide",
    description: "Main presentation title and subtitle",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="20" y="30" width="120" height="16" rx="2" fill="#38bdf8"/>
      <rect x="20" y="52" width="80" height="8" rx="2" fill="#94a3b8"/>`,
  },
  {
    id: "TITLE_AND_CONTENT",
    name: "Title and Content",
    description: "Slide title with large content body",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="15" y="12" width="90" height="10" rx="2" fill="#38bdf8"/>
      <rect x="15" y="28" width="130" height="50" rx="2" fill="#334155"/>`,
  },
  {
    id: "SECTION_HEADER",
    name: "Section Header",
    description: "Centered section divider and header",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="0" y="32" width="160" height="26" fill="#0284c7"/>
      <rect x="30" y="40" width="100" height="10" rx="2" fill="#ffffff"/>`,
  },
  {
    id: "TWO_CONTENT",
    name: "Two Content",
    description: "Slide title with 2 equal content columns",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="15" y="12" width="90" height="10" rx="2" fill="#38bdf8"/>
      <rect x="15" y="28" width="60" height="50" rx="2" fill="#334155"/>
      <rect x="85" y="28" width="60" height="50" rx="2" fill="#334155"/>`,
  },
  {
    id: "COMPARISON",
    name: "Comparison",
    description: "Slide title with 2 headers and 2 columns",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="15" y="10" width="80" height="8" rx="2" fill="#38bdf8"/>
      <rect x="15" y="24" width="60" height="8" rx="2" fill="#0284c7"/>
      <rect x="85" y="24" width="60" height="8" rx="2" fill="#0284c7"/>
      <rect x="15" y="36" width="60" height="42" rx="2" fill="#334155"/>
      <rect x="85" y="36" width="60" height="42" rx="2" fill="#334155"/>`,
  },
  {
    id: "TITLE_ONLY",
    name: "Title Only",
    description: "Top header title bar with blank workspace",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="15" y="12" width="100" height="12" rx="2" fill="#38bdf8"/>`,
  },
  {
    id: "BLANK",
    name: "Blank",
    description: "Completely empty canvas",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>`,
  },
  {
    id: "CONTENT_WITH_CAPTION",
    name: "Content with Caption",
    description: "Main content frame with side title & caption",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="12" y="20" width="50" height="10" rx="2" fill="#38bdf8"/>
      <rect x="12" y="36" width="50" height="42" rx="2" fill="#334155"/>
      <rect x="68" y="20" width="80" height="58" rx="2" fill="#0f172a" stroke="#334155"/>`,
  },
  {
    id: "PICTURE_WITH_CAPTION",
    name: "Picture with Caption",
    description: "Picture frame with side caption text",
    previewSvg: `<rect width="100%" height="100%" fill="#1e293b"/>
      <rect x="12" y="20" width="50" height="10" rx="2" fill="#38bdf8"/>
      <rect x="12" y="36" width="50" height="42" rx="2" fill="#334155"/>
      <rect x="68" y="20" width="80" height="58" rx="2" fill="#0284c7" opacity="0.4"/>
      <circle cx="108" cy="49" r="12" fill="#38bdf8"/>`,
  },
];

export function createPPTTemplateDocument(templateId: PPTTemplateId): MasterLayoutDocument {
  const elements: LayoutElement[] = [];

  const baseFont = {
    family: "Inter",
    size: 18,
    weight: 400 as const,
    italic: false,
    color: "#0f172a",
  };

  if (templateId === "BNI_WELCOME_SLIDE_1") {
    elements.push(
      {
        id: "bni-welcome-text",
        type: "text",
        bbox: { x: 2.5, y: 0.8, w: 8.333, h: 0.8 },
        text: "WELCOME TO",
        font: { family: "Calibri", size: 40, weight: 700 as const, color: "#222222" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-center-logo",
        type: "image",
        bbox: { x: 3.666, y: 1.45, w: 6.0, h: 3.2 },
        assetId: "_seed/bni-logo",
      },
      {
        id: "bni-date-text",
        type: "text",
        bbox: { x: 2.5, y: 4.85, w: 8.333, h: 0.7 },
        text: "09 September 2026",
        font: { family: "Calibri", size: 32, weight: 700 as const, color: "#222222" },
        align: "center",
        verticalAlign: "middle",
      }
    );
  } else if (templateId === "BNI_WELCOME_VISITORS_TABLE") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        text: "Welcome Visitors",
        font: { family: "Calibri", size: 48, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-table",
        type: "table",
        bbox: { x: 1.5, y: 1.5, w: 10.333, h: 3.9 },
        rows: 5,
        cols: 3,
        colWidths: [1.0, 5.0, 4.333],
        rowHeights: [0.65, 0.65, 0.65, 0.65, 0.65],
        borderColor: "#E2E8F0",
        borderWidth: 1,
        cells: [
          [
            { text: "#", font: { family: "Calibri", size: 16, weight: 700 as const, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "center", verticalAlign: "middle" },
            { text: "Visitor Name", font: { family: "Calibri", size: 16, weight: 700 as const, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
            { text: "Invited By", font: { family: "Calibri", size: 16, weight: 700 as const, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
          ],
          [
            { text: "1", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" }, align: "center", verticalAlign: "middle" },
            { text: "Amit Sharma", font: { family: "Calibri", size: 14, weight: 600 as const, color: "#222222" }, align: "left", verticalAlign: "middle" },
            { text: "Rohan Nahta", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#555555" }, align: "left", verticalAlign: "middle" },
          ],
          [
            { text: "2", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" }, align: "center", verticalAlign: "middle" },
            { text: "Pooja Mehta", font: { family: "Calibri", size: 14, weight: 600 as const, color: "#222222" }, align: "left", verticalAlign: "middle" },
            { text: "Gaurang Shah", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#555555" }, align: "left", verticalAlign: "middle" },
          ],
          [
            { text: "3", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" }, align: "center", verticalAlign: "middle" },
            { text: "Vikram Patel", font: { family: "Calibri", size: 14, weight: 600 as const, color: "#222222" }, align: "left", verticalAlign: "middle" },
            { text: "Chirag Shah", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#555555" }, align: "left", verticalAlign: "middle" },
          ],
          [
            { text: "4", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" }, align: "center", verticalAlign: "middle" },
            { text: "", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" }, align: "left", verticalAlign: "middle" },
            { text: "", font: { family: "Calibri", size: 14, weight: 400 as const, color: "#555555" }, align: "left", verticalAlign: "middle" },
          ],
        ],
      }
    );
  } else if (templateId === "BNI_WEEKLY_PRESENTATION") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 3.0, y: 0.27, w: 7.0, h: 0.94 },
        text: "Weekly Presentation",
        font: { family: "Calibri", size: 30, weight: 700 as const, color: "#C8102E" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-photo-placeholder",
        type: "rect",
        bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 },
        fill: { type: "solid", color: "#F3F4F6" },
        stroke: { color: "#CBD5E1", width: 2 },
        cornerRadius: 0.1,
      },
      {
        id: "bni-name",
        type: "text",
        bbox: { x: 4.7, y: 1.55, w: 8.3, h: 0.95 },
        text: "Member Name",
        font: { family: "Calibri", size: 44, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-category",
        type: "text",
        bbox: { x: 4.7, y: 2.6, w: 8.3, h: 1.1 },
        text: "Business Category",
        font: { family: "Calibri", size: 40, weight: 700 as const, color: "#222222" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-company",
        type: "text",
        bbox: { x: 4.7, y: 3.75, w: 8.3, h: 1.3 },
        text: "Company Name",
        font: { family: "Calibri", size: 48, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-next",
        type: "text",
        bbox: { x: 4.7, y: 5.1, w: 8.3, h: 0.85 },
        text: "Next Presenter – Next Member Name",
        font: { family: "Calibri", size: 20, weight: 400 as const, color: "#555555" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-timer",
        type: "media",
        bbox: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
        assetId: "countdown_30s_240px_silent.mp4",
        mediaType: "video",
        durationSeconds: 30,
        autoPlay: true,
      }
    );
  } else if (templateId === "BNI_REFERRALS_TESTIMONIALS") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 3.0, y: 0.27, w: 7.0, h: 0.94 },
        text: "Referrals & Testimonials",
        font: { family: "Calibri", size: 30, weight: 700 as const, color: "#C8102E" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-photo-placeholder",
        type: "rect",
        bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 },
        fill: { type: "solid", color: "#F3F4F6" },
        stroke: { color: "#FF9800", width: 6 },
        cornerRadius: 0.1,
      },
      {
        id: "bni-name",
        type: "text",
        bbox: { x: 5.0, y: 1.55, w: 4.0, h: 0.95 },
        text: "Member Name",
        font: { family: "Calibri", size: 44, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-category",
        type: "text",
        bbox: { x: 5.0, y: 2.6, w: 4.0, h: 0.9 },
        text: "Business Category",
        font: { family: "Calibri", size: 34, weight: 700 as const, color: "#222222" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-company",
        type: "text",
        bbox: { x: 5.0, y: 3.55, w: 4.0, h: 1.1 },
        text: "Company Name",
        font: { family: "Calibri", size: 24, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-next",
        type: "text",
        bbox: { x: 5.0, y: 4.7, w: 4.0, h: 0.7 },
        text: "Next Presenter – Next Member Name",
        font: { family: "Calibri", size: 16, weight: 400 as const, color: "#555555" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "bni-card-1",
        type: "rect",
        bbox: { x: 9.3, y: 1.5, w: 3.0, h: 1.15 },
        fill: { type: "solid", color: "#F8F8F8" },
        stroke: { color: "#E0E0E0", width: 1 },
        cornerRadius: 0.15,
      },
      {
        id: "bni-num-1",
        type: "text",
        bbox: { x: 9.3, y: 1.56, w: 3.0, h: 0.55 },
        text: "0",
        font: { family: "Calibri", size: 38, weight: 700 as const, color: "#C8102E" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-lbl-1",
        type: "text",
        bbox: { x: 9.3, y: 2.1, w: 3.0, h: 0.32 },
        text: "Referrals",
        font: { family: "Calibri", size: 14, weight: 400 as const, color: "#333333" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-card-2",
        type: "rect",
        bbox: { x: 9.3, y: 2.8, w: 3.0, h: 1.15 },
        fill: { type: "solid", color: "#F8F8F8" },
        stroke: { color: "#E0E0E0", width: 1 },
        cornerRadius: 0.15,
      },
      {
        id: "bni-num-2",
        type: "text",
        bbox: { x: 9.3, y: 2.86, w: 3.0, h: 0.55 },
        text: "0",
        font: { family: "Calibri", size: 38, weight: 700 as const, color: "#C8102E" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-lbl-2",
        type: "text",
        bbox: { x: 9.3, y: 3.4, w: 3.0, h: 0.32 },
        text: "1-2-1s",
        font: { family: "Calibri", size: 14, weight: 400 as const, color: "#333333" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-card-3",
        type: "rect",
        bbox: { x: 9.3, y: 4.1, w: 3.0, h: 1.15 },
        fill: { type: "solid", color: "#F8F8F8" },
        stroke: { color: "#E0E0E0", width: 1 },
        cornerRadius: 0.15,
      },
      {
        id: "bni-num-3",
        type: "text",
        bbox: { x: 9.3, y: 4.16, w: 3.0, h: 0.55 },
        text: "0",
        font: { family: "Calibri", size: 38, weight: 700 as const, color: "#C8102E" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-lbl-3",
        type: "text",
        bbox: { x: 9.3, y: 4.7, w: 3.0, h: 0.32 },
        text: "CEUs",
        font: { family: "Calibri", size: 14, weight: 400 as const, color: "#333333" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "bni-timer",
        type: "media",
        bbox: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
        assetId: "countdown_15s_240px_silent.mp4",
        mediaType: "video",
        durationSeconds: 15,
        autoPlay: true,
      }
    );
  } else if (templateId === "BNI_SPEAKER_ROTATION") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 0.5, y: 0.2, w: 10.0, h: 0.8 },
        text: "Speaker Rotation",
        font: { family: "Calibri", size: 36, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "pill-1",
        type: "rect",
        bbox: { x: 1.583, y: 1.5, w: 3.5, h: 0.6 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.3,
      },
      {
        id: "pill-txt-1",
        type: "text",
        bbox: { x: 1.583, y: 1.5, w: 3.5, h: 0.6 },
        text: "29-Jul-2026",
        font: { family: "Calibri", size: 24, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "speaker-1",
        type: "text",
        bbox: { x: 0.333, y: 2.3, w: 6.0, h: 1.5 },
        text: "LT 19",
        font: { family: "Calibri", size: 28, weight: 400 as const, color: "#222222" },
        align: "center",
        verticalAlign: "top",
      },
      {
        id: "pill-2",
        type: "rect",
        bbox: { x: 8.25, y: 1.5, w: 3.5, h: 0.6 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.3,
      },
      {
        id: "pill-txt-2",
        type: "text",
        bbox: { x: 8.25, y: 1.5, w: 3.5, h: 0.6 },
        text: "05-Aug-2026",
        font: { family: "Calibri", size: 24, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "speaker-2",
        type: "text",
        bbox: { x: 7.0, y: 2.3, w: 6.0, h: 1.5 },
        text: "Ravi Shah & Nirav Thakkar",
        font: { family: "Calibri", size: 28, weight: 400 as const, color: "#222222" },
        align: "center",
        verticalAlign: "top",
      },
      {
        id: "pill-3",
        type: "rect",
        bbox: { x: 1.583, y: 4.0, w: 3.5, h: 0.6 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.3,
      },
      {
        id: "pill-txt-3",
        type: "text",
        bbox: { x: 1.583, y: 4.0, w: 3.5, h: 0.6 },
        text: "12-Aug-2026",
        font: { family: "Calibri", size: 24, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "speaker-3",
        type: "text",
        bbox: { x: 0.333, y: 4.8, w: 6.0, h: 1.5 },
        text: "Vipul Prajapati & Lalitkumar",
        font: { family: "Calibri", size: 28, weight: 400 as const, color: "#222222" },
        align: "center",
        verticalAlign: "top",
      },
      {
        id: "pill-4",
        type: "rect",
        bbox: { x: 8.25, y: 4.0, w: 3.5, h: 0.6 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.3,
      },
      {
        id: "pill-txt-4",
        type: "text",
        bbox: { x: 8.25, y: 4.0, w: 3.5, h: 0.6 },
        text: "19-Aug-2026",
        font: { family: "Calibri", size: 24, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "speaker-4",
        type: "text",
        bbox: { x: 7.0, y: 4.8, w: 6.0, h: 1.5 },
        text: "Jigar Shah & Swapnil Shah",
        font: { family: "Calibri", size: 28, weight: 400 as const, color: "#222222" },
        align: "center",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "BNI_ANNUAL_INVESTMENT") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        text: "TOTAL ANNUAL INVESTMENT",
        font: { family: "Calibri", size: 44, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "card-bg-1",
        type: "rect",
        bbox: { x: 0.366, y: 1.6, w: 6.0, h: 4.5 },
        fill: { type: "solid", color: "#F8F8F8" },
        stroke: { color: "#C8102E", width: 2 },
        cornerRadius: 0.2,
      },
      {
        id: "card-hdr-1",
        type: "rect",
        bbox: { x: 0.666, y: 1.85, w: 5.4, h: 0.8 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.15,
      },
      {
        id: "card-hdrtxt-1",
        type: "text",
        bbox: { x: 0.666, y: 1.9, w: 5.4, h: 0.7 },
        text: "For New Members\nINR 1,34,749",
        font: { family: "Calibri", size: 20, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "card-body-1",
        type: "text",
        bbox: { x: 0.866, y: 3.0, w: 5.0, h: 2.7 },
        text: "Annual Membership Fees: INR 61,117\nAnnual Experience Fees: INR 73,632\n\n+ GST",
        font: { family: "Calibri", size: 20, weight: 700 as const, color: "#222222" },
        align: "left",
        verticalAlign: "top",
      },
      {
        id: "card-bg-2",
        type: "rect",
        bbox: { x: 6.966, y: 1.6, w: 6.0, h: 4.5 },
        fill: { type: "solid", color: "#F8F8F8" },
        stroke: { color: "#C8102E", width: 2 },
        cornerRadius: 0.2,
      },
      {
        id: "card-hdr-2",
        type: "rect",
        bbox: { x: 7.266, y: 1.85, w: 5.4, h: 0.8 },
        fill: { type: "solid", color: "#C8102E" },
        cornerRadius: 0.15,
      },
      {
        id: "card-hdrtxt-2",
        type: "text",
        bbox: { x: 7.266, y: 1.9, w: 5.4, h: 0.7 },
        text: "For Renewing Members\nINR 1,27,670",
        font: { family: "Calibri", size: 18, weight: 700 as const, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "card-body-2",
        type: "text",
        bbox: { x: 7.466, y: 3.0, w: 5.0, h: 2.7 },
        text: "Annual Membership Fees: INR 54,038\nAnnual Experience Fees: INR 73,632\n\n+ GST",
        font: { family: "Calibri", size: 20, weight: 700 as const, color: "#222222" },
        align: "left",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "BNI_INCLUSIONS_LIST") {
    elements.push(
      {
        id: "bni-title",
        type: "text",
        bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        text: "Inclusions in Experience Fees",
        font: { family: "Calibri", size: 40, weight: 700 as const, color: "#C8102E" },
        align: "left",
        verticalAlign: "middle",
      }
    );
    const items = [
      "Hotel Rent",
      "Breakfast",
      "Audio Visual System",
      "Meeting Stationary",
      "Rosters",
      "LTRTs / Sicilian Connect",
      "Sicilian Spot NFC Cards",
    ];
    items.forEach((item, idx) => {
      const cy = 1.52 + idx * 0.65;
      elements.push(
        {
          id: `bullet-${idx}`,
          type: "ellipse",
          bbox: { x: 1.0, y: cy, w: 0.25, h: 0.25 },
          fill: { type: "solid", color: "#C8102E" },
        },
        {
          id: `item-${idx}`,
          type: "text",
          bbox: { x: 1.6, y: cy - 0.12, w: 9.833, h: 0.5 },
          text: item,
          font: { family: "Calibri", size: 20, weight: 400 as const, color: "#222222" },
          align: "left",
          verticalAlign: "middle",
        }
      );
    });
  } else if (templateId === "TITLE_SLIDE") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 1.5, y: 2.2, w: 10.333, h: 1.5 },
        text: "Click to add title",
        font: { ...baseFont, size: 40, weight: 700 as const, color: "#0f172a" },
        align: "center",
        verticalAlign: "middle",
      },
      {
        id: "subtitle-el-1",
        type: "text",
        bbox: { x: 2.0, y: 4.0, w: 9.333, h: 1.2 },
        text: "Click to add subtitle",
        font: { ...baseFont, size: 22, color: "#475569" },
        align: "center",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "TITLE_AND_CONTENT") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 0.8, y: 0.6, w: 11.733, h: 0.9 },
        text: "Click to add title",
        font: { ...baseFont, size: 32, weight: 700 as const, color: "#0f172a" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "content-el-1",
        type: "text",
        bbox: { x: 0.8, y: 1.8, w: 11.733, h: 4.8 },
        text: "Click to add text",
        font: { ...baseFont, size: 20, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "SECTION_HEADER") {
    elements.push(
      {
        id: "section-bg-1",
        type: "rect",
        bbox: { x: 0, y: 2.8, w: 13.333, h: 2.2 },
        fill: { type: "solid", color: "#0284c7" },
      },
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 1.0, y: 3.3, w: 11.333, h: 1.2 },
        text: "Click to add section title",
        font: { ...baseFont, size: 36, weight: 700 as const, color: "#ffffff" },
        align: "center",
        verticalAlign: "middle",
      }
    );
  } else if (templateId === "TWO_CONTENT") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 0.8, y: 0.6, w: 11.733, h: 0.9 },
        text: "Click to add title",
        font: { ...baseFont, size: 32, weight: 700 as const, color: "#0f172a" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "content-el-1",
        type: "text",
        bbox: { x: 0.8, y: 1.8, w: 5.6, h: 4.8 },
        text: "Click to add text (Column 1)",
        font: { ...baseFont, size: 18, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      },
      {
        id: "content-el-2",
        type: "text",
        bbox: { x: 6.9, y: 1.8, w: 5.6, h: 4.8 },
        text: "Click to add text (Column 2)",
        font: { ...baseFont, size: 18, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "COMPARISON") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 0.8, y: 0.5, w: 11.733, h: 0.8 },
        text: "Click to add title",
        font: { ...baseFont, size: 30, weight: 700 as const, color: "#0f172a" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "header-el-1",
        type: "text",
        bbox: { x: 0.8, y: 1.5, w: 5.6, h: 0.6 },
        text: "Header 1",
        font: { ...baseFont, size: 22, weight: 600 as const, color: "#0284c7" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "header-el-2",
        type: "text",
        bbox: { x: 6.9, y: 1.5, w: 5.6, h: 0.6 },
        text: "Header 2",
        font: { ...baseFont, size: 22, weight: 600 as const, color: "#0284c7" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "content-el-1",
        type: "text",
        bbox: { x: 0.8, y: 2.3, w: 5.6, h: 4.4 },
        text: "Click to add text",
        font: { ...baseFont, size: 18, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      },
      {
        id: "content-el-2",
        type: "text",
        bbox: { x: 6.9, y: 2.3, w: 5.6, h: 4.4 },
        text: "Click to add text",
        font: { ...baseFont, size: 18, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "TITLE_ONLY") {
    elements.push({
      id: "title-el-1",
      type: "text",
      bbox: { x: 0.8, y: 0.8, w: 11.733, h: 1.0 },
      text: "Click to add title",
      font: { ...baseFont, size: 36, weight: 700 as const, color: "#0f172a" },
      align: "left",
      verticalAlign: "middle",
    });
  } else if (templateId === "CONTENT_WITH_CAPTION") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 0.8, y: 1.0, w: 4.2, h: 0.8 },
        text: "Click to add title",
        font: { ...baseFont, size: 28, weight: 700 as const, color: "#0f172a" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "caption-el-1",
        type: "text",
        bbox: { x: 0.8, y: 2.0, w: 4.2, h: 4.5 },
        text: "Click to add caption text describing the content on the right.",
        font: { ...baseFont, size: 16, color: "#475569" },
        align: "left",
        verticalAlign: "top",
      },
      {
        id: "content-el-1",
        type: "text",
        bbox: { x: 5.4, y: 1.0, w: 7.1, h: 5.5 },
        text: "Click to add main content box",
        font: { ...baseFont, size: 20, color: "#334155" },
        align: "left",
        verticalAlign: "top",
      }
    );
  } else if (templateId === "PICTURE_WITH_CAPTION") {
    elements.push(
      {
        id: "title-el-1",
        type: "text",
        bbox: { x: 0.8, y: 1.0, w: 4.2, h: 0.8 },
        text: "Click to add title",
        font: { ...baseFont, size: 28, weight: 700 as const, color: "#0f172a" },
        align: "left",
        verticalAlign: "middle",
      },
      {
        id: "caption-el-1",
        type: "text",
        bbox: { x: 0.8, y: 2.0, w: 4.2, h: 4.5 },
        text: "Click to add caption text for the picture.",
        font: { ...baseFont, size: 16, color: "#475569" },
        align: "left",
        verticalAlign: "top",
      },
      {
        id: "picture-box-1",
        type: "rect",
        bbox: { x: 5.4, y: 1.0, w: 7.1, h: 5.5 },
        fill: { type: "solid", color: "#f1f5f9" },
        stroke: { color: "#0284c7", width: 2 },
      }
    );
  }

  return {
    version: 1,
    size: { w: 13.333, h: 7.5, unit: "in" },
    background: { type: "color", value: "#ffffff" },
    elements,
    slots: [],
  };
}
