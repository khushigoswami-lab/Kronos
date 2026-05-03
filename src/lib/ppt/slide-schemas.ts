/**
 * Shared types for slide-content schemas served by /api/ppt/slide-schemas.
 * The shape mirrors meeting_config.py field definitions in the ppt-service.
 *
 * Used by both the field components (slide-manager/fields/*) and the panel
 * that fetches the schema and renders the right field per slide.
 */

export interface PythonFieldDef {
  /** Field key — e.g. "video_path", "title", "people". */
  key: string;
  /** Human-readable label shown next to the input. */
  label: string;
  /** Renderer hint matching the field component to use. */
  type:
    | "text"
    | "textarea"
    | "number"
    | "video"
    | "pptx"
    | "photo"
    | "image"
    | "stat_list"
    | "person_list"
    | "visitor_list"
    | "slot_list"
    | "sponsor_videos"
    | "power_slots"
    | "hidden";
  /** Initial value if the user hasn't entered one. */
  default?: string;
  /** Placeholder shown inside an empty input. */
  placeholder?: string;
  /** For *_list types — soft cap on number of items. */
  count?: number;
  /** For slot_list — list of sub-field keys per slot (e.g. ["date", "names"]). */
  slot_fields?: string[];
  /** For slot_list — input type per slot sub-field (e.g. {date: "date", names: "text"}).
   *  Defaults to "text" for any sub-field not listed. */
  slot_field_types?: Record<string, "text" | "date">;
}
