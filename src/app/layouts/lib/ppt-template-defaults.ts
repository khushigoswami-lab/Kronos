import type { MasterLayoutDocument, LayoutElement } from "@/lib/ppt/master-layout";

export type PPTTemplateId =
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

  if (templateId === "TITLE_SLIDE") {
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
