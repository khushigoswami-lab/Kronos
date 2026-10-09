/** Five effective choices; omitted flags are false. Null is legacy, not a choice.
 * Explicit false booleans are valid and retained in the payload echo.
 */
export function isMemberFields(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  if (Object.keys(value).some((key) => !["role", "category", "company"].includes(key) || typeof value[key] !== "boolean")) return false;
  return !(value.role === true && (value.category === true || value.company === true));
}
