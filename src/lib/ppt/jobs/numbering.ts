import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { parseDeckNumberingDefinitions, type DeckNumberingDefinition } from "../deck-numbering-from-cache";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export interface PptDeckNumberingUpdate {
  chapterId: string;
  jobId: string;
  slideKeys: Array<string | null>;
  slidesCount: number;
  generatedAt: string;
}

interface PersistedPptDeckNumbering {
  jobId?: string;
  slideKeys: Array<string | null>;
  slidesCount: number;
  generatedAt: string;
  enabledDefinitions?: DeckNumberingDefinition[];
}

export interface DeckNumberingSelection {
  version: number;
  token: string;
}

interface BoundSelection extends DeckNumberingSelection {
  jobId?: string;
  admissionState?: "rejected";
}

function jsonRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? { ...raw as Record<string, unknown> } : {};
}

function selectionFrom(raw: unknown): BoundSelection | null {
  const value = jsonRecord(jsonRecord(raw).numberingSelection);
  if (!Number.isSafeInteger(value.version) || (value.version as number) < 1 ||
    typeof value.token !== "string" || !UUID_RE.test(value.token) ||
    (value.jobId !== undefined && (typeof value.jobId !== "string" || !UUID_RE.test(value.jobId))) ||
    (value.admissionState !== undefined && value.admissionState !== "rejected") ||
    (value.admissionState === "rejected" && value.jobId !== undefined)) return null;
  return { version: value.version as number, token: value.token,
    ...(value.admissionState === "rejected" ? { admissionState: "rejected" as const } : {}),
    ...(value.jobId ? { jobId: value.jobId as string } : {}) };
}

function sameSelection(current: BoundSelection | null, expected: DeckNumberingSelection): boolean {
  return current?.version === expected.version && current.token === expected.token;
}

/** Reserve request order before awaiting admission, independently of artifact time. */
export async function reserveDeckNumberingSelection(chapterId: string): Promise<DeckNumberingSelection | null> {
  if (!chapterId) throw new TypeError("PPT numbering chapterId must be a non-empty string");
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE
    `;
    if (!rows.length) return null;
    const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { lastDeckNumbering: true, updatedAt: true } });
    if (!chapter) return null;
    const raw = jsonRecord(chapter.lastDeckNumbering);
    const current = selectionFrom(raw);
    // Corrupt selection metadata must not silently reopen the legacy poll path.
    if (raw.numberingSelection !== undefined && !current) throw new TypeError("Invalid PPT numbering selection");
    const version = (current?.version ?? 0) + 1;
    if (!Number.isSafeInteger(version)) throw new RangeError("PPT numbering selection version exhausted");
    const selection = { version, token: randomUUID() };
    await tx.chapter.update({ where: { id: chapterId }, data: {
      // Numbering is not a permission change. Read the current revision under
      // the row lock and explicitly preserve it through Prisma @updatedAt.
      updatedAt: chapter.updatedAt,
      lastDeckNumbering: { ...raw, numberingSelection: selection } as Prisma.InputJsonObject,
    } });
    return selection;
  });
}

/** A definitive admission refusal retains the fence and last successful deck.
 * A delayed failure cannot cancel a newer reservation or an already bound job.
 * Transport errors/timeouts are uncertain and must remain pending instead.
 */
export async function rejectDeckNumberingSelection(
  chapterId: string,
  expected: DeckNumberingSelection,
): Promise<boolean> {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE
    `;
    if (!rows.length) return false;
    const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { lastDeckNumbering: true, updatedAt: true } });
    if (!chapter) return false;
    const raw = jsonRecord(chapter.lastDeckNumbering);
    const current = selectionFrom(raw);
    if (!sameSelection(current, expected) || current?.jobId || current?.admissionState === "rejected") return false;
    await tx.chapter.update({ where: { id: chapterId }, data: {
      updatedAt: chapter.updatedAt,
      lastDeckNumbering: { ...raw, numberingSelection: { ...current, admissionState: "rejected" } } as Prisma.InputJsonObject,
    } });
    return true;
  });
}

/** Read before status service I/O; the writer compares again under the row lock. */
export async function captureDeckNumberingSelection(chapterId: string): Promise<string | null> {
  const chapter = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { lastDeckNumbering: true } });
  const raw = jsonRecord(chapter?.lastDeckNumbering);
  const selection = selectionFrom(raw);
  if (raw.numberingSelection !== undefined && !selection) throw new TypeError("Invalid PPT numbering selection");
  return selection?.token ?? null;
}

function validTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_TIMESTAMP_RE.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function validSlideKeys(value: unknown): value is Array<string | null> {
  return (
    Array.isArray(value) &&
    value.every(
      (slideKey) =>
        slideKey === null ||
        (typeof slideKey === "string" && slideKey.length > 0),
    )
  );
}

function parsePersistedNumbering(
  value: unknown,
): PersistedPptDeckNumbering | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const hasJobId = Object.prototype.hasOwnProperty.call(record, "jobId");
  if (
    (hasJobId &&
      !UUID_RE.test(typeof record.jobId === "string" ? record.jobId : "")) ||
    !validSlideKeys(record.slideKeys) ||
    !Number.isSafeInteger(record.slidesCount) ||
    (record.slidesCount as number) < 0 ||
    record.slidesCount !== record.slideKeys.length ||
    !validTimestamp(record.generatedAt)
  ) {
    return null;
  }
  const enabledDefinitions = parseDeckNumberingDefinitions(record.enabledDefinitions);
  return {
    ...(hasJobId ? { jobId: record.jobId as string } : {}),
    slideKeys: [...record.slideKeys],
    slidesCount: record.slidesCount as number,
    generatedAt: record.generatedAt,
    ...(enabledDefinitions ? { enabledDefinitions } : {}),
  };
}

function validateUpdate(
  update: PptDeckNumberingUpdate,
): PersistedPptDeckNumbering {
  if (typeof update.chapterId !== "string" || update.chapterId.length === 0) {
    throw new TypeError("PPT numbering chapterId must be a non-empty string");
  }
  if (!UUID_RE.test(update.jobId)) {
    throw new TypeError("PPT numbering jobId must be a canonical UUID");
  }
  if (!validSlideKeys(update.slideKeys)) {
    throw new TypeError("PPT numbering slideKeys are invalid");
  }
  if (
    !Number.isSafeInteger(update.slidesCount) ||
    update.slidesCount < 0 ||
    update.slidesCount !== update.slideKeys.length
  ) {
    throw new TypeError("PPT numbering slidesCount is invalid");
  }
  if (!validTimestamp(update.generatedAt)) {
    throw new TypeError("PPT numbering generatedAt must be an ISO timestamp");
  }
  return {
    jobId: update.jobId,
    slideKeys: [...update.slideKeys],
    slidesCount: update.slidesCount,
    generatedAt: update.generatedAt,
  };
}

export async function cacheDeckNumberingIfNewer(
  update: PptDeckNumberingUpdate,
  context?: { selection: DeckNumberingSelection } | { pollToken: string | null },
): Promise<boolean> {
  const next = validateUpdate(update);

  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Chapter"
      WHERE "id" = ${update.chapterId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) return false;

    const chapter = await tx.chapter.findUnique({
      where: { id: update.chapterId },
      select: { lastDeckNumbering: true, updatedAt: true },
    });
    if (!chapter) return false;

    const raw = jsonRecord(chapter.lastDeckNumbering);
    const selection = selectionFrom(raw);
    if (raw.numberingSelection !== undefined && !selection) return false;
    if (selection && !context) return false;
    if (context && "pollToken" in context && context.pollToken !== (selection?.token ?? null)) return false;
    if (context && "selection" in context &&
      (!sameSelection(selection, context.selection) || selection?.jobId !== update.jobId)) return false;
    // No unbound reservation (including the first or a rejected one) proves
    // which job was admitted. Early completion is repaired only after binding.
    if (selection && selection.jobId !== update.jobId) return false;

    const current = parsePersistedNumbering(raw);
    const newlySelected = selection?.jobId === update.jobId && raw.publishedSelectionToken !== selection.token;
    if (!newlySelected && current && Date.parse(next.generatedAt) <= Date.parse(current.generatedAt)) return false;

    const pending = pendingSnapshots(chapter.lastDeckNumbering);
    // The status endpoint has only rendered origins. Resolve inputs by this
    // exact job ID; never reload today's definitions at completion time.
    const enabledDefinitions = pending[update.jobId] ??
      (current?.jobId === update.jobId ? current.enabledDefinitions : undefined);
    if (enabledDefinitions) next.enabledDefinitions = enabledDefinitions;
    delete pending[update.jobId];

    await tx.chapter.update({
      where: { id: update.chapterId },
      data: {
        updatedAt: chapter.updatedAt,
        lastDeckNumbering: { ...next,
          ...(selection ? { numberingSelection: selection,
            ...(selection.jobId === update.jobId ? { publishedSelectionToken: selection.token } : {}) } : {}),
          ...(Object.keys(pending).length ? { pendingDefinitionSnapshots: pending } : {}) } as unknown as Prisma.InputJsonObject,
      },
    });
    return true;
  });
}

function pendingSnapshots(raw: unknown): Record<string, DeckNumberingDefinition[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const pending = (raw as Record<string, unknown>).pendingDefinitionSnapshots;
  if (!pending || typeof pending !== "object" || Array.isArray(pending)) return {};
  const result: Record<string, DeckNumberingDefinition[]> = {};
  for (const [jobId, value] of Object.entries(pending)) {
    const definitions = parseDeckNumberingDefinitions(value);
    if (UUID_RE.test(jobId) && definitions) result[jobId] = definitions;
  }
  return result;
}

/** Retain submitted inputs durably without replacing the last successful deck.
 * The fingerprint includes these inputs, so deduplicated admissions share the
 * same snapshot. Cap abandoned/failed jobs at 32; an evicted job stays stale.
 */
export async function recordDeckNumberingDefinitions(
  chapterId: string,
  jobId: string,
  definitions: readonly DeckNumberingDefinition[],
  selection?: DeckNumberingSelection,
): Promise<boolean> {
  const snapshot = parseDeckNumberingDefinitions(definitions);
  if (!chapterId || !UUID_RE.test(jobId) || !snapshot) {
    throw new TypeError("PPT numbering definition snapshot is invalid");
  }
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE
    `;
    if (!rows.length) return false;
    const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { lastDeckNumbering: true, updatedAt: true } });
    if (!chapter) return false;
    const raw = chapter.lastDeckNumbering;
    const currentSelection = selectionFrom(raw);
    if (jsonRecord(raw).numberingSelection !== undefined && !currentSelection) return false;
    if (currentSelection && !selection) return false;
    if (selection && !sameSelection(currentSelection, selection)) return false;
    if (currentSelection?.admissionState === "rejected" ||
      (currentSelection?.jobId && currentSelection.jobId !== jobId)) return false;
    const current = parsePersistedNumbering(raw);
    const pending = pendingSnapshots(raw);
    let next: Record<string, unknown>;
    if (current?.jobId === jobId) {
      // A different caller can poll READY before this admission is recorded.
      if (current.enabledDefinitions && !selection) return false;
      // Same-job snapshots are immutable; a re-selection changes ownership only.
      next = { ...jsonRecord(raw), ...current, enabledDefinitions: current.enabledDefinitions ?? snapshot };
      delete pending[jobId];
    } else {
      if (pending[jobId] && !selection) return false;
      pending[jobId] ??= snapshot;
      next = jsonRecord(raw);
    }
    if (selection) next.numberingSelection = { ...selection, jobId };
    const bounded = Object.fromEntries(Object.entries(pending).slice(-32));
    delete next.pendingDefinitionSnapshots;
    if (Object.keys(bounded).length) next.pendingDefinitionSnapshots = bounded;
    await tx.chapter.update({ where: { id: chapterId }, data: {
      updatedAt: chapter.updatedAt,
      lastDeckNumbering: next as Prisma.InputJsonObject,
    } });
    return true;
  });
}
