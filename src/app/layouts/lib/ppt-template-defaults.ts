import type { MasterLayoutDocument, LayoutElement } from "@/lib/ppt/master-layout";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";

export type PPTTemplateId =
  | "BNI_WELCOME_SLIDE_1"
  | "BNI_SUCCESS_STORY"
  | "BNI_PRESIDENT_ANNOUNCEMENT"
  | "BNI_TITLE_SPONSOR"
  | "BNI_SILVER_SPONSORS"
  | "BNI_WELCOME_VISITORS_TABLE"
  | "BNI_WEEKLY_PRESENTATION"
  | "BNI_REFERRALS_TESTIMONIALS"
  | "BNI_SPEAKER_ROTATION"
  | "BNI_CHAMPION"
  | "BNI_STATS_BIG_VALUE"
  | "BNI_CODE_OF_ETHICS"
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
    id: "BNI_SUCCESS_STORY",
    name: "BNI Success Story (Single Person)",
    description: "Single member presentation: circular photo on left, title on top, red accent line, name, category and company on right",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="40" y="6" width="80" height="7" rx="1" fill="#c8102e"/>
      <circle cx="32" cy="48" r="22" fill="#f1f5f9" stroke="#c8102e" stroke-width="2"/>
      <rect x="65" y="28" width="18" height="2" fill="#c8102e"/>
      <rect x="65" y="34" width="75" height="9" rx="1" fill="#c8102e"/>
      <rect x="65" y="47" width="60" height="6" rx="1" fill="#222222"/>
      <rect x="65" y="57" width="70" height="6" rx="1" fill="#c8102e"/>`,
  },
  {
    id: "BNI_PRESIDENT_ANNOUNCEMENT",
    name: "BNI President Announcement",
    description: "Single presenter with photo on left, role 'President' and name on right",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="75" height="6" rx="1" fill="#c8102e"/>
      <circle cx="32" cy="48" r="22" fill="#f1f5f9" stroke="#c8102e" stroke-width="2"/>
      <rect x="65" y="40" width="65" height="8" rx="1" fill="#c8102e"/>
      <rect x="65" y="52" width="55" height="7" rx="1" fill="#222222"/>`,
  },
  {
    id: "BNI_TITLE_SPONSOR",
    name: "BNI Title Sponsor",
    description: "Sponsor card with photo on left, company name and member name on right",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="60" height="6" rx="1" fill="#c8102e"/>
      <circle cx="32" cy="48" r="22" fill="#f1f5f9" stroke="#c8102e" stroke-width="2"/>
      <rect x="65" y="40" width="75" height="8" rx="1" fill="#c8102e"/>
      <rect x="65" y="52" width="55" height="7" rx="1" fill="#222222"/>`,
  },
  {
    id: "BNI_SILVER_SPONSORS",
    name: "BNI Sponsors Grid (6 Cards)",
    description: "6-member sponsor / committee grid with photos and company details",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="6" width="65" height="6" rx="1" fill="#c8102e"/>
      <rect x="15" y="18" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="60" y="18" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="105" y="18" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="15" y="52" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="60" y="52" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>
      <rect x="105" y="52" width="40" height="28" rx="2" fill="#f8fafc" stroke="#cbd5e1"/>`,
  },
  {
    id: "BNI_CHAMPION",
    name: "BNI Champion of the Month",
    description: "Champion recognition card with photo on left, award category and name on right",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="75" height="6" rx="1" fill="#c8102e"/>
      <circle cx="32" cy="48" r="22" fill="#f1f5f9" stroke="#c8102e" stroke-width="2"/>
      <rect x="65" y="40" width="60" height="8" rx="1" fill="#c8102e"/>
      <rect x="65" y="52" width="50" height="7" rx="1" fill="#222222"/>`,
  },
  {
    id: "BNI_STATS_BIG_VALUE",
    name: "BNI Stats / Big Value",
    description: "Large centered metric number with title and description",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="80" height="6" rx="1" fill="#c8102e"/>
      <rect x="40" y="28" width="80" height="26" rx="2" fill="#c8102e"/>
      <rect x="55" y="60" width="50" height="7" rx="1" fill="#222222"/>`,
  },
  {
    id: "BNI_CODE_OF_ETHICS",
    name: "BNI Code of Ethics",
    description: "6 BNI Code of Ethics bullet items with red chevron accents",
    previewSvg: `<rect width="100%" height="100%" fill="#ffffff"/>
      <rect x="15" y="8" width="70" height="6" rx="1" fill="#c8102e"/>
      <rect x="18" y="22" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="22" width="110" height="4" rx="1" fill="#222222"/>
      <rect x="18" y="32" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="32" width="105" height="4" rx="1" fill="#222222"/>
      <rect x="18" y="42" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="42" width="115" height="4" rx="1" fill="#222222"/>
      <rect x="18" y="52" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="52" width="100" height="4" rx="1" fill="#222222"/>
      <rect x="18" y="62" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="62" width="110" height="4" rx="1" fill="#222222"/>
      <rect x="18" y="72" width="6" height="4" fill="#c8102e"/>
      <rect x="28" y="72" width="95" height="4" rx="1" fill="#222222"/>`,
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
    return defaultLayoutDocument("welcome");
  } else if (templateId === "BNI_SUCCESS_STORY") {
    return defaultLayoutDocument("single_person");
  } else if (templateId === "BNI_PRESIDENT_ANNOUNCEMENT") {
    return defaultLayoutDocument("presenter_card");
  } else if (templateId === "BNI_TITLE_SPONSOR") {
    return defaultLayoutDocument("sponsor");
  } else if (templateId === "BNI_SILVER_SPONSORS") {
    return defaultLayoutDocument("multi_person");
  } else if (templateId === "BNI_WELCOME_VISITORS_TABLE") {
    return defaultLayoutDocument("visitor_welcome");
  } else if (templateId === "BNI_WEEKLY_PRESENTATION") {
    return defaultLayoutDocument("weekly_presentation");
  } else if (templateId === "BNI_REFERRALS_TESTIMONIALS") {
    return defaultLayoutDocument("referrals_testimonials");
  } else if (templateId === "BNI_SPEAKER_ROTATION") {
    return defaultLayoutDocument("speaker_rotation");
  } else if (templateId === "BNI_CHAMPION") {
    return defaultLayoutDocument("champion");
  } else if (templateId === "BNI_STATS_BIG_VALUE") {
    return defaultLayoutDocument("stats");
  } else if (templateId === "BNI_CODE_OF_ETHICS") {
    return defaultLayoutDocument("ethics");
  } else if (templateId === "BNI_ANNUAL_INVESTMENT") {
    return defaultLayoutDocument("investment_card");
  } else if (templateId === "BNI_INCLUSIONS_LIST") {
    return defaultLayoutDocument("core_values");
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
