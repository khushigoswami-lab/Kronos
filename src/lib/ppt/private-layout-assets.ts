import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export const PRIVATE_LAYOUTS_DIRNAME = "private-layouts";

export type ManagedLayoutAsset = {
  id: string;
  chapterId: string;
  filename: string;
  sha256: string;
};

export type PrivateLayoutAssetPaths = {
  uploadDir?: string;
  cwd?: string;
};

export class PrivateLayoutAssetError extends Error {}

function effectiveUploadDir(paths: PrivateLayoutAssetPaths): string {
  return path.resolve(paths.uploadDir ?? process.env.UPLOAD_DIR ?? path.join(paths.cwd ?? process.cwd(), "uploads"));
}

function effectiveCwd(paths: PrivateLayoutAssetPaths): string {
  return path.resolve(paths.cwd ?? process.cwd());
}

function rejectUnsafeSegment(value: string, field: string): void {
  if (!value || value.includes("\0") || value.includes("/") || value.includes("\\") || value === "." || value === "..") {
    throw new PrivateLayoutAssetError(`Invalid private layout asset ${field}`);
  }
}

function assertUnder(root: string, candidate: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  const relative = path.relative(resolvedRoot, resolvedCandidate);
  if (
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new PrivateLayoutAssetError("Private layout asset path is outside its chapter root");
  }
  return resolvedCandidate;
}

export function privateLayoutAssetUrl(chapterId: string, assetId: string): string {
  return `/api/chapters/${encodeURIComponent(chapterId)}/ppt-assets/${encodeURIComponent(assetId)}`;
}

export function privateLayoutAssetRoot(paths: PrivateLayoutAssetPaths, chapterId: string): string {
  rejectUnsafeSegment(chapterId, "chapter id");
  return path.join(effectiveUploadDir(paths), PRIVATE_LAYOUTS_DIRNAME, chapterId);
}

export function resolvePrivateLayoutAssetPath(
  paths: PrivateLayoutAssetPaths,
  chapterId: string,
  filename: string,
): string {
  rejectUnsafeSegment(filename, "filename");
  const root = privateLayoutAssetRoot(paths, chapterId);
  return assertUnder(root, path.join(root, filename));
}

function legacyLayoutAssetCandidates(
  paths: PrivateLayoutAssetPaths,
  asset: Pick<ManagedLayoutAsset, "chapterId" | "filename">,
): string[] {
  const uploadDir = effectiveUploadDir(paths);
  const cwd = effectiveCwd(paths);
  const privatePath = resolvePrivateLayoutAssetPath(paths, asset.chapterId, asset.filename);
  const publicFromCwd = path.join(cwd, "public", "uploads", "layouts", asset.chapterId, asset.filename);
  const uploadLayout = path.join(uploadDir, "layouts", asset.chapterId, asset.filename);
  const publicSibling = path.resolve(uploadDir, "..", "public", "uploads", "layouts", asset.chapterId, asset.filename);
  const cwdUpload = path.join(cwd, "uploads", "layouts", asset.chapterId, asset.filename);
  return [privatePath, publicFromCwd, uploadLayout, publicSibling, cwdUpload];
}

async function existingFile(candidates: string[]): Promise<string | null> {
  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // A candidate is optional while rolling existing managed layout files over.
    }
  }
  return null;
}

async function sha256At(filePath: string): Promise<string> {
  return createHash("sha256").update(await readFile(filePath)).digest("hex");
}

function assertExpectedHash(actual: string, expected: string, assetId: string): void {
  if (actual !== expected) {
    throw new PrivateLayoutAssetError(`Layout asset ${assetId} hash does not match managed metadata`);
  }
}

export type PrivateLayoutCopyResult = {
  assetId: string;
  sourcePath: string;
  destinationPath: string;
  sha256: string;
  copied: boolean;
  dryRun: boolean;
};

/**
 * Idempotently copy an existing managed layout file into the private namespace.
 * It never moves or removes the old public file; callers may close public HTTP
 * only after every record has a successful copy/hash result.
 */
export async function ensurePrivateLayoutAssetCopy(
  asset: ManagedLayoutAsset,
  paths: PrivateLayoutAssetPaths & { dryRun?: boolean } = {},
): Promise<PrivateLayoutCopyResult> {
  const destinationPath = resolvePrivateLayoutAssetPath(paths, asset.chapterId, asset.filename);
  const sourcePath = await existingFile(legacyLayoutAssetCandidates(paths, asset));
  if (!sourcePath) {
    throw new PrivateLayoutAssetError(`Layout asset ${asset.id} has no managed source file`);
  }

  const sourceHash = await sha256At(sourcePath);
  assertExpectedHash(sourceHash, asset.sha256, asset.id);
  const sourceAlreadyPrivate = sourcePath === destinationPath;
  if (paths.dryRun || sourceAlreadyPrivate) {
    return {
      assetId: asset.id,
      sourcePath,
      destinationPath,
      sha256: sourceHash,
      copied: false,
      dryRun: Boolean(paths.dryRun),
    };
  }

  await mkdir(path.dirname(destinationPath), { recursive: true });
  let copied = false;
  try {
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
    copied = true;
  } catch (error) {
    if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }

  const destinationHash = await sha256At(destinationPath);
  assertExpectedHash(destinationHash, asset.sha256, asset.id);
  return {
    assetId: asset.id,
    sourcePath,
    destinationPath,
    sha256: destinationHash,
    copied,
    dryRun: false,
  };
}

const privateAssetRoute = /^\/api\/chapters\/([^/?#]+)\/ppt-assets\/([^/?#]+)$/;

export type RendererPrivateLayoutAsset = Pick<ManagedLayoutAsset, "id" | "chapterId" | "filename">;

function parsePrivateLayoutAssetUrl(value: string): { chapterId: string; assetId: string } | null {
  const match = privateAssetRoute.exec(value);
  if (!match) return null;
  try {
    return { chapterId: decodeURIComponent(match[1]), assetId: decodeURIComponent(match[2]) };
  } catch {
    throw new PrivateLayoutAssetError("Invalid encoded private layout asset URL");
  }
}

/** Return every asset ID referenced by an exact private asset route in a JSON payload. */
export function collectPrivateLayoutAssetIds(value: unknown, chapterId: string, found = new Set<string>()): string[] {
  if (typeof value === "string") {
    const parsed = parsePrivateLayoutAssetUrl(value);
    if (parsed) {
      if (parsed.chapterId !== chapterId) {
        throw new PrivateLayoutAssetError("PPT payload references a private asset outside its chapter");
      }
      found.add(parsed.assetId);
    }
    return [...found];
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectPrivateLayoutAssetIds(item, chapterId, found));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((item) => collectPrivateLayoutAssetIds(item, chapterId, found));
  }
  return [...found];
}

/**
 * Rewrite only already-authorized private asset URLs to internal renderer
 * paths. Callers must materialize/hash-verify the referenced assets before
 * passing the resulting payload to an external renderer.
 */
export function resolvePrivateLayoutAssetUrlsDeep(
  value: unknown,
  chapterId: string,
  assets: RendererPrivateLayoutAsset[],
): unknown {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const visit = (current: unknown): unknown => {
    if (typeof current === "string") {
      const parsed = parsePrivateLayoutAssetUrl(current);
      if (!parsed) return current;
      if (parsed.chapterId !== chapterId) {
        throw new PrivateLayoutAssetError("PPT payload references a private asset outside its chapter");
      }
      const asset = byId.get(parsed.assetId);
      if (!asset || asset.chapterId !== chapterId) {
        throw new PrivateLayoutAssetError("PPT payload references an unknown private layout asset");
      }
      return resolvePrivateLayoutAssetPath({}, chapterId, asset.filename);
    }
    if (Array.isArray(current)) return current.map(visit);
    if (current && typeof current === "object") {
      return Object.fromEntries(Object.entries(current as Record<string, unknown>).map(([key, nested]) => [key, visit(nested)]));
    }
    return current;
  };
  return visit(value);
}
