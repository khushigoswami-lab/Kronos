import path from "path";

const POISONED_PUBLIC_RE =
  /^\/app(?:\/public)?\/uploads\/(members|profile|slide-content)\/(.+)$/;

function safeSegments(relativePath: string): string[] {
  if (relativePath.includes("\\") || relativePath.includes("\0")) {
    throw new Error("Invalid PPT asset path");
  }
  const segments = relativePath.split("/");
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new Error("Invalid PPT asset path");
  }
  return segments;
}

function under(root: string, relativePath: string): string {
  return path.join(root, ...safeSegments(relativePath));
}

/** Map a supported upload URL to its canonical container path. */
export function resolvePptAssetUrl(value: string): string {
  const poisoned = POISONED_PUBLIC_RE.exec(value);
  if (poisoned) {
    return under(
      path.join(process.cwd(), "public", "uploads"),
      `${poisoned[1]}/${poisoned[2]}`,
    );
  }
  if (value.startsWith("/uploads/")) {
    const relativePath = value.slice("/uploads/".length);
    const segments = safeSegments(relativePath);
    const isPublicVolume = ["members", "profile", "slide-content"].includes(
      segments[0],
    );
    const root = isPublicVolume
      ? path.join(process.cwd(), "public", "uploads")
      : path.join(process.cwd(), "uploads");
    return path.join(root, ...segments);
  }
  if (value.startsWith("/member-photos/")) {
    return under(
      path.join(process.cwd(), "public", "member-photos"),
      value.slice("/member-photos/".length),
    );
  }
  return value;
}

/** Validate an upload URL while preserving the external-PPT legacy mount. */
export function resolveExternalPptAssetUrl(value: string): string {
  if (!value.startsWith("/uploads/")) return value;
  const relativePath = value.slice("/uploads/".length);
  return under(path.join(process.cwd(), "public", "uploads"), relativePath);
}
