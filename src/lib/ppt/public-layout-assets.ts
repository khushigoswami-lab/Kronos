import path from "node:path";

export class PublicLayoutAssetPathError extends Error {}

function safeSegment(value: string, field: string): void {
  if (!value || value.includes("\0") || value.includes("/") || value.includes("\\") || value === "." || value === "..") {
    throw new PublicLayoutAssetPathError(`Invalid public layout ${field}`);
  }
}

/** Resolve only the historical static public location used by approved branding. */
export function resolvePublicLayoutAssetPath(chapterId: string, filename: string): string {
  safeSegment(chapterId, "chapter id");
  safeSegment(filename, "filename");
  const root = path.resolve(process.cwd(), "public", "uploads", "layouts", chapterId);
  const resolved = path.resolve(root, filename);
  const relative = path.relative(root, resolved);
  if (relative === "" || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new PublicLayoutAssetPathError("Public layout path is outside its chapter root");
  }
  return resolved;
}
