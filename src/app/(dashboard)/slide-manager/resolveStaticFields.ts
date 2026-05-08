/**
 * Per-templateKey form schema for the "edit content" sheet of custom STATIC
 * and custom DESIGNATION slides. R12 / Change E. Each templateKey maps to
 * a small, opinionated set of fields the admin can tweak inline without
 * round-tripping through the Python schema service. Custom slides with
 * unknown / null templateKey (e.g. an admin-added DESIGNATION row before any
 * role is linked) get a single editable display label so they're not stuck.
 */
export type StaticFieldType = "text" | "textarea" | "toggle";

export interface StaticField {
  key: string;
  label: string;
  type: StaticFieldType;
}

export function resolveStaticFields(
  templateKey: string | null | undefined,
): StaticField[] {
  switch (templateKey) {
    case "image_slide":
      return [
        { key: "image_path", label: "Image URL or path", type: "text" },
        { key: "full_slide", label: "Full-bleed (fills entire slide)", type: "toggle" },
      ];
    case "title_only":
      return [{ key: "title", label: "Title", type: "text" }];
    case "text_content":
      return [
        { key: "title", label: "Title", type: "text" },
        { key: "content", label: "Bullet points (one per line)", type: "textarea" },
      ];
    case "big_value":
      return [
        { key: "value", label: "Value", type: "text" },
        { key: "label", label: "Label", type: "text" },
      ];
    default:
      // Custom DESIGNATION rows or unknown templates — admin can at least
      // edit the display label so the row isn't unconfigurable.
      return [{ key: "label", label: "Display label", type: "text" }];
  }
}
