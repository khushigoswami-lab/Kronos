import type { MasterLayoutDocument, LayoutElement, LayoutSlot } from "./master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "./master-layout";
import type { TemplateKey } from "./template-slots";

// ============================================================================
// layout-defaults — Factory producing BNI-standard MasterLayoutDocuments.
//
// Generates accurate BNI layout designs matching the canonical Kronos meeting
// presentation deck (fonts, placements, accent geometries, and required slots).
//
// CRITICAL: ZERO HARDCODED NAMES, DATES, OR MEMBER DATA.
// All dynamic content is represented via typed LayoutSlots that are filled
// dynamically from chapter database and meeting data at PPT generation time.
// ============================================================================

const defaultTitleFont = { family: "Calibri", size: 44, weight: 700 as const, color: "#C8102E" };
const defaultSubtitleFont = { family: "Calibri", size: 32, weight: 700 as const, color: "#222222" };
const defaultNameFont = { family: "Calibri", size: 44, weight: 700 as const, color: "#C8102E" };
const defaultBodyFont = { family: "Calibri", size: 24, weight: 600 as const, color: "#222222" };

export function defaultLayoutDocument(templateKey?: TemplateKey): MasterLayoutDocument {
  const elements: LayoutElement[] = [];
  const slots: LayoutSlot[] = [];

  switch (templateKey) {
    // ── 1. Single Person (Success Story / Coordinator / Feature) ───────────
    case "single_person": {
      // Slide chrome
      elements.push(
        {
          id: "accent-bar",
          type: "rect",
          bbox: { x: 5.0, y: 1.45, w: 0.84, h: 0.05 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      // Dynamic slots
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Slide Title",
          text: "Success Story",
          defaultFont: { family: "Calibri", size: 40, weight: 700, color: "#C8102E" },
          align: "center",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Member Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Member Name",
          defaultFont: { family: "Calibri", size: 44, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 5.0, y: 1.55, w: 7.5, h: 0.95 },
        },
        {
          id: "slot-subtitle",
          kind: "subtitle",
          name: "category",
          label: "Category",
          text: "Category / Classification",
          defaultFont: { family: "Calibri", size: 24, weight: 700, color: "#222222" },
          align: "left",
          bbox: { x: 5.0, y: 2.6, w: 7.5, h: 0.7 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "company",
          label: "Company",
          text: "Company Name",
          defaultFont: { family: "Calibri", size: 18, weight: 400, color: "#C8102E" },
          bbox: { x: 5.0, y: 3.4, w: 7.5, h: 0.8 },
        }
      );
      break;
    }

    // ── 2. Welcome Slide ───────────────────────────────────────────────────
    case "welcome": {
      elements.push(
        {
          id: "bni-welcome-text",
          type: "text",
          bbox: { x: 2.5, y: 0.8, w: 8.333, h: 0.8 },
          text: "WELCOME TO",
          font: { family: "Calibri", size: 40, weight: 700, color: "#222222" },
          align: "center",
          verticalAlign: "middle",
        },
        {
          id: "bni-center-logo",
          type: "image",
          bbox: { x: 3.666, y: 1.45, w: 6.0, h: 3.2 },
          assetId: "_seed/bni-logo",
        }
      );
      slots.push(
        {
          id: "slot-body",
          kind: "body",
          name: "date",
          label: "Meeting Date",
          text: "Meeting Date / Details",
          defaultFont: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
          bbox: { x: 2.5, y: 4.85, w: 8.333, h: 0.7 },
        }
      );
      break;
    }

    // ── 3. Multi Person Grid (Sponsors, Committees, Clubs) ─────────────────
    case "multi_person": {
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Silver Sponsors",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photos",
          label: "Members Grid",
          photoShape: "circle",
          photoCount: 6,
          bbox: { x: 0.85, y: 1.5, w: 11.6, h: 4.8 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "names",
          label: "Names & Companies",
          defaultFont: { family: "Calibri", size: 16, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 0.85, y: 1.5, w: 11.6, h: 4.8 },
        }
      );
      break;
    }

    // ── 4. Presenter Card (President Announcement / Coordinator) ───────────
    case "presenter_card": {
      elements.push(
        {
          id: "accent-bar",
          type: "rect",
          bbox: { x: 4.9, y: 4.5, w: 0.84, h: 0.05 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.63, y: 1.32, w: 3.62, h: 4.87 },
        },
        {
          id: "slot-subtitle",
          kind: "subtitle",
          name: "role",
          label: "Role / Designation",
          text: "Role / Designation",
          defaultFont: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
          align: "left",
          bbox: { x: 4.79, y: 2.85, w: 7.5, h: 1.2 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Presenter Name",
          defaultFont: { family: "Calibri", size: 28, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 4.79, y: 4.62, w: 7.5, h: 0.6 },
        }
      );
      break;
    }

    // ── 5. Champion of the Month ───────────────────────────────────────────
    case "champion": {
      elements.push(
        {
          id: "accent-bar",
          type: "rect",
          bbox: { x: 4.79, y: 4.5, w: 0.84, h: 0.05 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      slots.push(
        {
          id: "slot-title-top",
          kind: "title",
          name: "header",
          label: "Slide Title",
          text: "Champion of the Month",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.63, y: 1.32, w: 3.62, h: 4.87 },
        },
        {
          id: "slot-title",
          kind: "title",
          name: "award",
          label: "Award Category",
          text: "Award Category",
          defaultFont: defaultSubtitleFont,
          align: "left",
          bbox: { x: 4.79, y: 3.47, w: 7.5, h: 0.75 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Champion Name",
          defaultFont: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
          align: "left",
          bbox: { x: 4.79, y: 4.62, w: 7.5, h: 0.6 },
        }
      );
      break;
    }

    // ── 6. Sponsor (Title Sponsor) ─────────────────────────────────────────
    case "sponsor": {
      elements.push(
        {
          id: "accent-bar",
          type: "rect",
          bbox: { x: 4.79, y: 4.5, w: 0.84, h: 0.05 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Title Sponsor",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.63, y: 1.32, w: 3.62, h: 4.87 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "company",
          label: "Company",
          text: "Company Name",
          defaultFont: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
          bbox: { x: 4.79, y: 3.47, w: 7.5, h: 0.75 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Sponsor Name",
          defaultFont: { family: "Calibri", size: 28, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 4.79, y: 4.62, w: 7.5, h: 0.6 },
        }
      );
      break;
    }

    // ── 7. Mentor Card ─────────────────────────────────────────────────────
    case "mentor_card": {
      elements.push(
        {
          id: "accent-bar",
          type: "rect",
          bbox: { x: 4.79, y: 4.5, w: 0.84, h: 0.05 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Mentor Coordinator",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.35, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.63, y: 1.32, w: 3.62, h: 4.87 },
        },
        {
          id: "slot-subtitle",
          kind: "subtitle",
          name: "role",
          label: "Role",
          text: "Role / Designation",
          defaultFont: { family: "Calibri", size: 32, weight: 700, color: "#222222" },
          align: "left",
          bbox: { x: 4.79, y: 3.47, w: 7.5, h: 0.75 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Coordinator Name",
          defaultFont: { family: "Calibri", size: 28, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 4.79, y: 4.62, w: 7.5, h: 0.6 },
        }
      );
      break;
    }

    // ── 8. Visitor Welcome (Table) ─────────────────────────────────────────
    case "visitor_welcome": {
      elements.push(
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
              { text: "#", font: { family: "Calibri", size: 16, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "center", verticalAlign: "middle" },
              { text: "Visitor Name", font: { family: "Calibri", size: 16, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
              { text: "Invited By", font: { family: "Calibri", size: 16, weight: 700, color: "#FFFFFF" }, fill: { type: "solid", color: "#C8102E" }, align: "left", verticalAlign: "middle" },
            ],
            [
              { text: "1", font: { family: "Calibri", size: 14, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 600, color: "#222222" }, align: "left", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
            ],
            [
              { text: "2", font: { family: "Calibri", size: 14, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 600, color: "#222222" }, align: "left", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
            ],
            [
              { text: "3", font: { family: "Calibri", size: 14, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 600, color: "#222222" }, align: "left", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
            ],
            [
              { text: "4", font: { family: "Calibri", size: 14, weight: 400, color: "#222222" }, align: "center", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 600, color: "#222222" }, align: "left", verticalAlign: "middle" },
              { text: "—", font: { family: "Calibri", size: 14, weight: 400, color: "#555555" }, align: "left", verticalAlign: "middle" },
            ],
          ],
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Welcome Visitors",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Visitors List",
          photoShape: "circle",
          bbox: { x: 1.5, y: 1.5, w: 10.333, h: 3.9 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Visitor Names",
          defaultFont: defaultNameFont,
          align: "left",
          bbox: { x: 1.5, y: 1.5, w: 10.333, h: 3.9 },
        }
      );
      break;
    }

    // ── 9. Weekly Presentation (Single Member Pitch) ───────────────────────
    case "weekly_presentation": {
      elements.push(
        {
          id: "bni-next-bar",
          type: "rect",
          bbox: { x: 0.5, y: 6.2, w: 12.333, h: 0.6 },
          fill: { type: "solid", color: "#C8102E" },
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.2, w: 12.333, h: 0.8 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Member Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.8, y: 1.5, w: 4.2, h: 4.4 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Member Name",
          defaultFont: { family: "Calibri", size: 40, weight: 700, color: "#C8102E" },
          align: "left",
          bbox: { x: 5.4, y: 1.8, w: 7.0, h: 0.8 },
        },
        {
          id: "slot-category",
          kind: "body",
          name: "category",
          label: "Category",
          text: "Category / Classification",
          defaultFont: { family: "Calibri", size: 26, weight: 700, color: "#222222" },
          bbox: { x: 5.4, y: 2.7, w: 7.0, h: 0.7 },
        },
        {
          id: "slot-company",
          kind: "body",
          name: "company",
          label: "Company",
          text: "Company Name",
          defaultFont: { family: "Calibri", size: 22, weight: 400, color: "#555555" },
          bbox: { x: 5.4, y: 3.5, w: 7.0, h: 0.7 },
        },
        {
          id: "slot-product-media",
          kind: "photo_grid",
          name: "product_media",
          label: "Product photos / video",
          photoShape: "rect",
          photoCount: 1,
          mediaFit: "contain",
          bbox: { x: 5.4, y: 4.3, w: 7.0, h: 1.6 },
        },
        {
          id: "slot-next",
          kind: "body",
          name: "next_presenter",
          label: "Next Presenter",
          text: "Next Presenter: Upcoming Member",
          defaultFont: { family: "Calibri", size: 20, weight: 700, color: "#FFFFFF" },
          bbox: { x: 0.5, y: 6.2, w: 12.333, h: 0.6 },
        }
      );
      break;
    }

    // ── 10. Referrals & Testimonials ───────────────────────────────────────
    case "referrals_testimonials": {
      // 3 Stat Cards chrome
      elements.push(
        {
          id: "stat-card-1",
          type: "rect",
          bbox: { x: 9.3, y: 1.5, w: 3.0, h: 1.1 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#CBD5E1", width: 1.5 },
          cornerRadius: 0.15,
        },
        {
          id: "stat-card-2",
          type: "rect",
          bbox: { x: 9.3, y: 2.8, w: 3.0, h: 1.1 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#CBD5E1", width: 1.5 },
          cornerRadius: 0.15,
        },
        {
          id: "stat-card-3",
          type: "rect",
          bbox: { x: 9.3, y: 4.1, w: 3.0, h: 1.1 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#CBD5E1", width: 1.5 },
          cornerRadius: 0.15,
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Referrals & Testimonials",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.2, w: 10.0, h: 0.8 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Member Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Member Details",
          defaultFont: defaultNameFont,
          align: "left",
          bbox: { x: 5.0, y: 1.55, w: 4.0, h: 3.8 },
        }
      );
      break;
    }

    // ── 11. Speaker Rotation ───────────────────────────────────────────────
    case "speaker_rotation": {
      // 4 pills grid chrome
      elements.push(
        {
          id: "pill-1",
          type: "rect",
          bbox: { x: 1.58, y: 1.5, w: 3.5, h: 0.6 },
          fill: { type: "solid", color: "#C8102E" },
          cornerRadius: 0.3,
        },
        {
          id: "pill-2",
          type: "rect",
          bbox: { x: 8.25, y: 1.5, w: 3.5, h: 0.6 },
          fill: { type: "solid", color: "#C8102E" },
          cornerRadius: 0.3,
        },
        {
          id: "pill-3",
          type: "rect",
          bbox: { x: 1.58, y: 4.0, w: 3.5, h: 0.6 },
          fill: { type: "solid", color: "#C8102E" },
          cornerRadius: 0.3,
        },
        {
          id: "pill-4",
          type: "rect",
          bbox: { x: 8.25, y: 4.0, w: 3.5, h: 0.6 },
          fill: { type: "solid", color: "#C8102E" },
          cornerRadius: 0.3,
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Speaker Rotation",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.2, w: 10.0, h: 0.8 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "schedule",
          label: "Speaker Schedule",
          text: "Upcoming Speakers Schedule",
          defaultFont: defaultBodyFont,
          bbox: { x: 0.33, y: 1.5, w: 12.67, h: 4.8 },
        }
      );
      break;
    }

    // ── 12. Stats / Big Value ──────────────────────────────────────────────
    case "stats":
    case "person_stats":
    case "member_stats":
    case "big_value": {
      if (templateKey === "stats") {
        slots.push(
          {
            id: "slot-title",
            kind: "title",
            name: "title",
            label: "Metric Title",
            text: "Total Metric",
            defaultFont: defaultTitleFont,
            align: "left",
            bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
          },
          {
            id: "slot-body",
            kind: "body",
            name: "metric",
            label: "Metric Value & Label",
            text: "0\nMetric Summary",
            defaultFont: { family: "Calibri", size: 60, weight: 700, color: "#C8102E" },
            bbox: { x: 0.5, y: 1.8, w: 12.333, h: 4.3 },
          }
        );
      } else if (templateKey === "person_stats" || templateKey === "member_stats") {
        slots.push(
          {
            id: "slot-title",
            kind: "title",
            name: "title",
            label: "Title",
            text: "Member Performance",
            defaultFont: defaultTitleFont,
            align: "left",
            bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
          },
          {
            id: "slot-photo",
            kind: "photo_grid",
            name: "photo",
            label: "Photo",
            photoShape: "circle",
            photoCount: 1,
            bbox: { x: 0.63, y: 1.32, w: 3.62, h: 4.87 },
          },
          {
            id: "slot-names",
            kind: "names",
            name: "name",
            label: "Member Name",
            defaultFont: defaultNameFont,
            align: "left",
            bbox: { x: 4.79, y: 4.62, w: 7.5, h: 0.6 },
          },
          {
            id: "slot-body",
            kind: "body",
            name: "metric",
            label: "Metric",
            text: "0",
            defaultFont: { family: "Calibri", size: 60, weight: 700, color: "#C8102E" },
            bbox: { x: 4.79, y: 1.8, w: 7.5, h: 2.5 },
          }
        );
      } else {
        slots.push(
          {
            id: "slot-body",
            kind: "body",
            name: "metric",
            label: "Metric Value & Label",
            text: "0\nMetric Label",
            defaultFont: { family: "Calibri", size: 80, weight: 700, color: "#C8102E" },
            bbox: { x: 0.5, y: 1.8, w: 12.333, h: 4.3 },
          }
        );
      }
      break;
    }

    // ── 13. BNI Code of Ethics ─────────────────────────────────────────────
    case "ethics": {
      const ethics = [
        "I will provide the quality of services at the prices that I have quoted.",
        "I will be truthful with the members and their referrals.",
        "I will build goodwill and trust among members and their referrals.",
        "I will take responsibility for following up on the referrals I receive.",
        "I will live up to the ethical standards of my profession.",
        "I will display a positive and supportive attitude with BNI members.",
      ];
      ethics.forEach((item, idx) => {
        const y = 1.4 + idx * 0.7;
        elements.push(
          {
            id: `bullet-${idx + 1}`,
            type: "rect",
            bbox: { x: 0.8, y: y + 0.1, w: 0.35, h: 0.25 },
            fill: { type: "solid", color: "#C8102E" },
            cornerRadius: 0.05,
          },
          {
            id: `item-${idx + 1}`,
            type: "text",
            bbox: { x: 1.4, y, w: 10.5, h: 0.55 },
            text: item,
            font: { family: "Calibri", size: 20, weight: 600, color: "#222222" },
            align: "left",
            verticalAlign: "middle",
          }
        );
      });
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "BNI Code of Ethics",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "body",
          label: "Ethics Items",
          defaultFont: defaultBodyFont,
          bbox: { x: 0.8, y: 1.4, w: 11.2, h: 4.8 },
        }
      );
      break;
    }

    // ── 14. Core Values ────────────────────────────────────────────────────
    case "core_values": {
      const values = [
        "Givers Gain®",
        "Building Relationships",
        "Lifelong Learning",
        "Traditions + Innovation",
        "Positive Attitude",
        "Accountability",
        "Recognition",
      ];
      values.forEach((val, idx) => {
        const x = idx < 4 ? 1.0 : 7.0;
        const y = 1.5 + (idx % 4) * 1.2;
        elements.push(
          {
            id: `val-card-${idx + 1}`,
            type: "rect",
            bbox: { x, y, w: 5.3, h: 0.9 },
            fill: { type: "solid", color: "#F8FAFC" },
            stroke: { color: "#C8102E", width: 1.5 },
            cornerRadius: 0.15,
          },
          {
            id: `val-text-${idx + 1}`,
            type: "text",
            bbox: { x: x + 0.3, y, w: 4.7, h: 0.9 },
            text: val,
            font: { family: "Calibri", size: 22, weight: 700, color: "#C8102E" },
            align: "left",
            verticalAlign: "middle",
          }
        );
      });
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Our Core Values",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "body",
          label: "Core Values",
          defaultFont: defaultBodyFont,
          bbox: { x: 1.0, y: 1.5, w: 11.3, h: 4.8 },
        }
      );
      break;
    }

    // ── 15. Annual Investment ──────────────────────────────────────────────
    case "investment_card": {
      elements.push(
        {
          id: "inv-card-1",
          type: "rect",
          bbox: { x: 0.5, y: 1.5, w: 5.8, h: 4.8 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#C8102E", width: 2 },
          cornerRadius: 0.2,
        },
        {
          id: "inv-card-1-pill",
          type: "rect",
          bbox: { x: 0.8, y: 1.75, w: 5.2, h: 0.75 },
          fill: { type: "solid", color: "#C8102E" },
          cornerRadius: 0.15,
        },
        {
          id: "inv-card-2",
          type: "rect",
          bbox: { x: 7.0, y: 1.5, w: 5.8, h: 4.8 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#16A34A", width: 2 },
          cornerRadius: 0.2,
        },
        {
          id: "inv-card-2-pill",
          type: "rect",
          bbox: { x: 7.3, y: 1.75, w: 5.2, h: 0.75 },
          fill: { type: "solid", color: "#16A34A" },
          cornerRadius: 0.15,
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "TOTAL ANNUAL INVESTMENT",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "details",
          label: "Investment Details",
          text: "Membership Investment Details",
          defaultFont: defaultBodyFont,
          bbox: { x: 0.5, y: 1.5, w: 12.3, h: 4.8 },
        }
      );
      break;
    }

    // ── 16. Upcoming Renewals (Columns) ────────────────────────────────────
    case "renewal_columns": {
      elements.push(
        {
          id: "renewal-col-1",
          type: "rect",
          bbox: { x: 2.0, y: 1.5, w: 4.2, h: 4.8 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#C8102E", width: 2 },
          cornerRadius: 0.15,
        },
        {
          id: "renewal-col-2",
          type: "rect",
          bbox: { x: 7.1, y: 1.5, w: 4.2, h: 4.8 },
          fill: { type: "solid", color: "#F8FAFC" },
          stroke: { color: "#C8102E", width: 2 },
          cornerRadius: 0.15,
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Upcoming Renewals",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "renewals",
          label: "Renewals List",
          text: "Upcoming Renewal Members",
          defaultFont: defaultBodyFont,
          bbox: { x: 2.0, y: 1.5, w: 9.3, h: 4.8 },
        }
      );
      break;
    }

    // ── 17. I Have (Slips Checklist) ───────────────────────────────────────
    case "i_have": {
      const items = [
        "Done ____ 1-2-1s",
        "____ Referrals",
        "____ Testimonials",
        "____ Visitors",
        "____ Thank you slips",
      ];
      items.forEach((txt, idx) => {
        elements.push({
          id: `item-${idx + 1}`,
          type: "text",
          bbox: { x: 2.0, y: 2.0 + idx * 0.85, w: 9.33, h: 0.7 },
          text: txt,
          font: { family: "Calibri", size: 28, weight: 600, color: "#222222" },
          align: "left",
          verticalAlign: "middle",
        });
      });
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Referrals & Testimonials",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        },
        {
          id: "slot-body",
          kind: "body",
          name: "checklist",
          label: "Checklist",
          defaultFont: defaultBodyFont,
          bbox: { x: 2.0, y: 1.0, w: 9.33, h: 5.2 },
        }
      );
      break;
    }

    // ── 18. Title Only (Section Dividers / Intro / Thank You) ──────────────
    case "title_only": {
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Slide Title",
          defaultFont: { family: "Calibri", size: 54, weight: 700, color: "#C8102E" },
          align: "center",
          bbox: { x: 1.0, y: 2.2, w: 11.333, h: 2.5 },
        }
      );
      break;
    }

    // ── 19. Video Slide ────────────────────────────────────────────────────
    case "video":
    case "sponsor_video_sequence": {
      elements.push(
        {
          id: "video-frame",
          type: "media",
          bbox: { x: 2.0, y: 1.3, w: 9.333, h: 5.25 },
          assetId: "video.mp4",
          mediaType: "video",
          autoPlay: true,
        }
      );
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Video Slide",
          defaultFont: defaultTitleFont,
          align: "center",
          bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
        }
      );
      break;
    }

    // ── 20. Side by Side ───────────────────────────────────────────────────
    case "side_by_side": {
      slots.push(
        {
          id: "slot-title",
          kind: "title",
          name: "title",
          label: "Title",
          text: "Side by Side",
          defaultFont: defaultTitleFont,
          align: "left",
          bbox: { x: 0.5, y: 0.2, w: 12.333, h: 0.8 },
        },
        {
          id: "slot-photo",
          kind: "photo_grid",
          name: "photo",
          label: "Photo",
          photoShape: "circle",
          photoCount: 1,
          bbox: { x: 0.8, y: 1.5, w: 5.0, h: 5.0 },
        },
        {
          id: "slot-names",
          kind: "names",
          name: "name",
          label: "Member Name",
          defaultFont: defaultNameFont,
          align: "left",
          bbox: { x: 6.5, y: 1.8, w: 6.0, h: 1.0 },
        }
      );
      break;
    }

    // ── Fallback for other templates ───────────────────────────────────────
    default: {
      if (templateKey) {
        const titleText = templateKey.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        elements.push(
          {
            id: "content-card",
            type: "rect",
            bbox: { x: 1.0, y: 1.5, w: 11.333, h: 5.0 },
            fill: { type: "solid", color: "#F8FAFC" },
            stroke: { color: "#CBD5E1", width: 1.5 },
            cornerRadius: 0.15,
          }
        );
        slots.push(
          {
            id: "slot-title",
            kind: "title",
            name: "title",
            label: "Title",
            text: titleText,
            defaultFont: defaultTitleFont,
            align: "left",
            bbox: { x: 0.5, y: 0.15, w: 12.333, h: 0.9 },
          },
          {
            id: "slot-body",
            kind: "body",
            name: "body",
            label: "Content",
            text: "Slide Content",
            defaultFont: defaultBodyFont,
            bbox: { x: 1.0, y: 1.5, w: 11.333, h: 5.0 },
          }
        );
      }
      break;
    }
  }

  return {
    version: 1,
    ...(templateKey ? { templateKey } : {}),
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "theme" },
    elements,
    slots,
  };
}

/** Default human-friendly name for a per-template default layout. */
export function defaultLayoutName(templateKey: TemplateKey): string {
  return `Default — ${templateKey}`;
}
