import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";

/**
 * Pull a TemplateKey out of the default-layout name pattern
 * ("Default — multi_person", "Default - sponsor"). Returns null when the
 * name doesn't match — admin-renamed or admin-created layouts carry
 * their templateKey in `document.templateKey` instead.
 */
export function parseTemplateKeyFromName(name: string): TemplateKey | null {
  const m = name.match(/^Default\s*[—-]\s*([a-z_]+)\s*$/i);
  if (!m) return null;
  const candidate = m[1].toLowerCase();
  return (TEMPLATE_KEYS as readonly string[]).includes(candidate)
    ? (candidate as TemplateKey)
    : null;
}

/**
 * Strip the "Default — " prefix for display purposes (row labels, dialog
 * titles/copy) — admins never see the raw factory-seeded name.
 */
export function stripDefaultPrefix(name: string): string {
  return name.replace(/^Default\s*[—-]\s*/, "");
}
