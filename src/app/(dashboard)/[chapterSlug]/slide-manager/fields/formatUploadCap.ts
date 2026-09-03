/**
 * formatUploadCap — render an upload cap value (in bytes) as a human-readable
 * string for use in field help text. Designed for the cap CONSTANTS defined
 * in src/lib/uploads/slide-content-upload.mjs, which are always whole-number
 * powers-of-1024 (50 MB, 500 MB, 1 GB, 100 MB threshold), so no decimals are
 * needed.
 *
 * For displaying ARBITRARY file sizes (e.g. "12.3 MB"), each field still uses
 * its own local formatSize() — that's a different concern (decimals + KB
 * fallback for tiny files).
 */
export function formatUploadCap(bytes: number): string {
  const GB = 1024 ** 3;
  const MB = 1024 ** 2;
  const KB = 1024;
  if (bytes >= GB && bytes % GB === 0) return `${bytes / GB} GB`;
  if (bytes >= MB && bytes % MB === 0) return `${bytes / MB} MB`;
  if (bytes >= KB && bytes % KB === 0) return `${bytes / KB} KB`;
  // Fallback for non-power-of-1024 values: round down to the nearest unit.
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(0)} MB`;
  if (bytes >= KB) return `${(bytes / KB).toFixed(0)} KB`;
  return `${bytes} B`;
}
