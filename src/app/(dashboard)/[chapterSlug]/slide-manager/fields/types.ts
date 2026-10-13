import type { PythonFieldDef } from "@/lib/ppt/slide-schemas";

export type { PythonFieldDef };

/**
 * Common props every field component receives. The parent panel (Task 10)
 * fetches the per-slide schema and renders one component per field, threading
 * value/onChange and the routing identifiers needed for uploads.
 */
export interface FieldProps<T = unknown> {
  field: PythonFieldDef;
  value: T | undefined;
  onChange: (value: T) => void;
  /** Validation message from parent. Rendered as red text below the input. */
  error?: string;
  /** Chapter id — included in the upload URL. */
  chapterId: string;
  /** Slide id — included in the upload URL. */
  slideId: string;
  /** Disable inputs while parent is saving. */
  disabled?: boolean;
}

/** Item shape for stat_list field type. Both value/label kept as strings to
 *  preserve Indian formatting like "53,882cr" and "3,56,436". */
export interface StatItem {
  value: string;
  label: string;
  icon?: string;
  /** Stable client-side id for reorder (not persisted server-side). */
  _rowId?: string;
}

/** Item shape for person_list field type. */
export interface PersonItem {
  name: string;
  photo: string;
  /** Stable client-side id for reorder (not persisted server-side). */
  _rowId?: string;
}

/** Item shape for visitor_list field type.
 *  Matches Python side; company/category are optional for legacy rows. */
export interface VisitorItem {
  visitor_name: string;
  company_name?: string;
  category?: string;
  invited_by: string;
}

/** Item shape for slot_list field type (slide_61 Speaker Rotation).
 *  Matches Python side: `{ date, names }` — see
 *  ppt-service/templates_misc.py::build_speaker_rotation_slide.
 *  team_label was dropped in C7; date is rendered with an HTML5 date picker
 *  driven by the field's `slot_field_types` schema entry. */
export interface SlotItem {
  date: string;
  names: string;
}
