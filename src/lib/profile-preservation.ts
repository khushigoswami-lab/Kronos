import { createHash } from "node:crypto";
import { Prisma, type Prisma as PrismaTypes } from "@prisma/client";

type TxClient = PrismaTypes.TransactionClient;

export type PreservedEntity = "PROFILE" | "DRAFT" | "SUBMISSION" | "MEDIA";

export interface PreservationMediaRef {
  url: string;
  bytes: number | null;
  sha256: string | null;
}

export interface PreservationEnvelope {
  schemaVersion: 1;
  entityKind: PreservedEntity;
  entityId: string;
  revision: number;
  requestId: string;
  payload: unknown;
  canonicalJsonSha256: string;
  mediaRefs: PreservationMediaRef[];
}

export interface ProfileWriteSuccess {
  ok: true;
  revision: number;
  entityId: string;
  replayed: boolean;
}

export interface ProfileWriteConflict {
  ok: false;
  status: 409;
  currentRevision: number;
  recoverable: true;
}

export type ProfileWriteResult = ProfileWriteSuccess | ProfileWriteConflict;

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Preservation payload contains a non-finite number");
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] === undefined) {
        throw new TypeError(`Preservation payload has undefined value at ${key}`);
      }
      normalized[key] = canonicalize(record[key]);
    }
    return normalized;
  }
  throw new TypeError(`Preservation payload has unsupported ${typeof value} value`);
}

export function canonicalJsonSha256(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(payload)), "utf8")
    .digest("hex");
}

function collectMediaUrls(value: unknown, key = "", urls = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectMediaUrls(item, key, urls));
    return urls;
  }
  if (value && typeof value === "object") {
    Object.entries(value as Record<string, unknown>).forEach(([childKey, childValue]) => {
      collectMediaUrls(childValue, childKey, urls);
    });
    return urls;
  }
  if (
    typeof value === "string" &&
    /(?:photo|video|logo|media|upload)/i.test(key) &&
    value.length > 0
  ) {
    urls.add(value);
  }
  return urls;
}

export function buildPreservationEnvelope(input: {
  entityKind: PreservedEntity;
  entityId: string;
  revision: number;
  requestId: string;
  payload: unknown;
  mediaRefs?: PreservationMediaRef[];
}): PreservationEnvelope {
  const normalized = canonicalize(input.payload);
  const mediaRefs = input.mediaRefs ?? Array.from(collectMediaUrls(normalized)).map((url) => ({
    url,
    bytes: null,
    sha256: null,
  }));

  return {
    schemaVersion: 1,
    entityKind: input.entityKind,
    entityId: input.entityId,
    revision: input.revision,
    requestId: input.requestId,
    payload: normalized,
    canonicalJsonSha256: canonicalJsonSha256(normalized),
    mediaRefs,
  };
}

export async function acquireProfileMemberLock(
  tx: TxClient,
  chapterId: string,
  memberId: string,
): Promise<void> {
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${chapterId}:${memberId}`}, 0))`,
  );
}

export async function appendProfileRevision(
  tx: TxClient,
  context: {
    chapterId: string;
    memberId: string;
    sourceEvent: string;
    envelope: PreservationEnvelope;
    triggeredBy?: string | null;
    submissionId?: string | null;
  },
): Promise<{ snapshotId: string }> {
  const snapshot = await tx.profileSnapshot.create({
    data: {
      chapterId: context.chapterId,
      memberId: context.memberId,
      snapshotJson: context.envelope as unknown as Prisma.InputJsonValue,
      source: `preservation_v1:${context.sourceEvent}`,
      triggeredBy: context.triggeredBy ?? null,
      submissionId: context.submissionId ?? null,
    },
    select: { id: true },
  });
  return { snapshotId: snapshot.id };
}

function isPreservationEnvelope(value: unknown): value is PreservationEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.schemaVersion === 1 &&
    typeof record.entityKind === "string" &&
    typeof record.entityId === "string" &&
    typeof record.revision === "number" &&
    typeof record.requestId === "string" &&
    typeof record.canonicalJsonSha256 === "string" &&
    Array.isArray(record.mediaRefs)
  );
}

export function readProfileSnapshot(snapshot: {
  source: string;
  snapshotJson: unknown;
}):
  | { kind: "legacy"; payload: unknown }
  | { kind: "preservation"; envelope: PreservationEnvelope } {
  if (snapshot.source.startsWith("preservation_v1:") && isPreservationEnvelope(snapshot.snapshotJson)) {
    return { kind: "preservation", envelope: snapshot.snapshotJson };
  }
  return { kind: "legacy", payload: snapshot.snapshotJson };
}
