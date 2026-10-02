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

export interface ProfileDraftWriteInput {
  chapterId: string;
  memberId: string;
  draftData: unknown;
  requestId: string;
  draftId?: string;
  expectedRevision?: number;
  startNewDraft?: boolean;
}

export interface ProfileSubmissionWriteInput {
  chapterId: string;
  memberId: string;
  profileData: unknown;
  requestId: string;
  draftId?: string;
  expectedDraftRevision?: number;
}

export interface ProfileSubmissionWriteSuccess {
  ok: true;
  submission: { id: string; revision: number };
  created: boolean;
  replayed: boolean;
}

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

function conflict(currentRevision: number): ProfileWriteConflict {
  return { ok: false, status: 409, currentRevision, recoverable: true };
}

function validRequestId(requestId: string): boolean {
  return requestId.length > 0 && requestId.length <= 200;
}

async function findIdempotentEnvelope(
  tx: TxClient,
  input: { chapterId: string; memberId: string; sourceEvent: string; requestId: string },
): Promise<PreservationEnvelope | null> {
  const snapshot = await tx.profileSnapshot.findFirst({
    where: {
      chapterId: input.chapterId,
      memberId: input.memberId,
      source: `preservation_v1:${input.sourceEvent}`,
      snapshotJson: { path: ["requestId"], equals: input.requestId },
    },
    orderBy: { triggeredAt: "desc" },
    select: { source: true, snapshotJson: true },
  });
  if (!snapshot) return null;
  const parsed = readProfileSnapshot(snapshot);
  return parsed.kind === "preservation" ? parsed.envelope : null;
}

/**
 * Serializes an editable draft write with the exact database lock used by the
 * legacy bridge. A sealed head is never reopened: callers must explicitly
 * request a new draft, which creates a new row and retains the old head.
 */
export async function saveProfileDraftRevision(
  tx: TxClient,
  input: ProfileDraftWriteInput,
): Promise<ProfileWriteResult> {
  if (!validRequestId(input.requestId)) throw new TypeError("Invalid profile draft request ID");
  await acquireProfileMemberLock(tx, input.chapterId, input.memberId);

  const replay = await findIdempotentEnvelope(tx, {
    ...input,
    sourceEvent: "draft.autosave",
  });
  if (replay) {
    return {
      ok: true,
      entityId: replay.entityId,
      revision: replay.revision,
      replayed: true,
    };
  }

  const latestDraft = await tx.profileDraft.findFirst({
    where: { memberId: input.memberId, state: "EDITING" },
    orderBy: { updatedAt: "desc" },
    select: { id: true, memberId: true, draftData: true, revision: true, state: true },
  });

  const editable = latestDraft?.state === "EDITING" ? latestDraft : null;
  if (input.draftId && (!editable || editable.id !== input.draftId)) {
    const retained = await tx.profileDraft.findFirst({
      where: { id: input.draftId, memberId: input.memberId },
      select: { revision: true },
    });
    return conflict(retained?.revision ?? latestDraft?.revision ?? 0);
  }

  if (editable && input.startNewDraft) return conflict(editable.revision);

  if (editable && input.expectedRevision !== undefined && editable.revision !== input.expectedRevision) {
    return conflict(editable.revision);
  }

  let draft: { id: string; revision: number };
  if (editable) {
    draft = await tx.profileDraft.update({
      where: { id: editable.id },
      data: { draftData: input.draftData as Prisma.InputJsonValue, revision: editable.revision + 1 },
      select: { id: true, revision: true },
    });
  } else {
    const retainedHead = await tx.profileDraft.findFirst({
      where: { memberId: input.memberId },
      orderBy: { updatedAt: "desc" },
      select: { revision: true, state: true },
    });
    if (retainedHead && !input.startNewDraft) return conflict(retainedHead.revision);
    draft = await tx.profileDraft.create({
      data: {
        memberId: input.memberId,
        draftData: input.draftData as Prisma.InputJsonValue,
        revision: 1,
        state: "EDITING",
      },
      select: { id: true, revision: true },
    });
  }

  await appendProfileRevision(tx, {
    chapterId: input.chapterId,
    memberId: input.memberId,
    sourceEvent: "draft.autosave",
    envelope: buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: draft.id,
      revision: draft.revision,
      requestId: input.requestId,
      payload: { state: "EDITING", draftData: input.draftData },
    }),
  });
  return { ok: true, entityId: draft.id, revision: draft.revision, replayed: false };
}

/**
 * Creates or revises the single pending submission and seals the exact
 * editable draft in the same member-locked transaction. The draft is never
 * deleted: a delayed autosave receives a recoverable conflict instead.
 */
export async function submitProfileRevision(
  tx: TxClient,
  input: ProfileSubmissionWriteInput,
): Promise<ProfileSubmissionWriteSuccess | ProfileWriteConflict> {
  if (!validRequestId(input.requestId)) throw new TypeError("Invalid profile submission request ID");
  await acquireProfileMemberLock(tx, input.chapterId, input.memberId);

  const replay = await findIdempotentEnvelope(tx, {
    ...input,
    sourceEvent: "submission.submit",
  });
  if (replay) {
    return {
      ok: true,
      submission: { id: replay.entityId, revision: replay.revision },
      created: false,
      replayed: true,
    };
  }

  const draft = input.draftId
    ? await tx.profileDraft.findFirst({
        where: { id: input.draftId, memberId: input.memberId },
        select: { id: true, revision: true, state: true, draftData: true },
      })
    : await tx.profileDraft.findFirst({
        where: { memberId: input.memberId, state: "EDITING" },
        orderBy: { updatedAt: "desc" },
        select: { id: true, revision: true, state: true, draftData: true },
      });
  if (draft && draft.state !== "EDITING") return conflict(draft.revision);
  if (draft && input.expectedDraftRevision !== undefined && draft.revision !== input.expectedDraftRevision) {
    return conflict(draft.revision);
  }

  const profile = await tx.memberProfile.findUnique({
    where: { memberId: input.memberId },
    select: { id: true },
  }) ?? await tx.memberProfile.create({
    data: { memberId: input.memberId },
    select: { id: true },
  });
  const pending = await tx.profileSubmission.findFirst({
    where: { memberId: input.memberId, status: "PENDING" },
    orderBy: { submittedAt: "desc" },
    select: { id: true, revision: true },
  });
  const submission = pending
    ? await tx.profileSubmission.update({
        where: { id: pending.id },
        data: {
          memberProfileId: profile.id,
          submittedData: input.profileData as Prisma.InputJsonValue,
          submittedAt: new Date(),
          revision: pending.revision + 1,
        },
        select: { id: true, revision: true },
      })
    : await tx.profileSubmission.create({
        data: {
          memberProfileId: profile.id,
          memberId: input.memberId,
          submittedData: input.profileData as Prisma.InputJsonValue,
          status: "PENDING",
          revision: 1,
        },
        select: { id: true, revision: true },
      });

  if (draft) {
    const sealed = await tx.profileDraft.update({
      where: { id: draft.id },
      data: { state: "SUBMITTED", revision: draft.revision + 1 },
      select: { id: true, revision: true },
    });
    await appendProfileRevision(tx, {
      chapterId: input.chapterId,
      memberId: input.memberId,
      sourceEvent: "draft.submit",
      submissionId: submission.id,
      envelope: buildPreservationEnvelope({
        entityKind: "DRAFT",
        entityId: sealed.id,
        revision: sealed.revision,
        requestId: input.requestId,
        payload: { state: "SUBMITTED", draftData: draft.draftData },
      }),
    });
  }
  await appendProfileRevision(tx, {
    chapterId: input.chapterId,
    memberId: input.memberId,
    sourceEvent: "submission.submit",
    submissionId: submission.id,
    envelope: buildPreservationEnvelope({
      entityKind: "SUBMISSION",
      entityId: submission.id,
      revision: submission.revision,
      requestId: input.requestId,
      payload: input.profileData,
    }),
  });
  return { ok: true, submission, created: !pending, replayed: false };
}
