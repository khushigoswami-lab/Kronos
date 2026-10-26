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
  /** The first-server compatibility adapter sets this for a request that did
   * not carry the revision/request-ID controls. */
  legacy?: boolean;
}

export interface ProfileSubmissionWriteInput {
  chapterId: string;
  memberId: string;
  profileData: unknown;
  requestId: string;
  draftId?: string;
  expectedDraftRevision?: number;
  legacy?: boolean;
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

function sameCanonicalPayload(left: unknown, right: unknown): boolean {
  return canonicalJsonSha256(left) === canonicalJsonSha256(right);
}

function validRequestId(requestId: string): boolean {
  return requestId.length > 0 && requestId.length <= 200;
}

function assertPreservationEnvelopeIntegrity(envelope: PreservationEnvelope): void {
  if (canonicalJsonSha256(envelope.payload) !== envelope.canonicalJsonSha256) {
    throw new Error("Profile preservation envelope integrity check failed");
  }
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
  if (parsed.kind !== "preservation") return null;
  assertPreservationEnvelopeIntegrity(parsed.envelope);
  return parsed.envelope;
}

/**
 * True when a submission with this request ID was already accepted. Routes use
 * it to let a replay of an accepted request return its original receipt (or the
 * payload-mismatch conflict) instead of being re-judged by newer input rules.
 * submitProfileRevision never writes a second submission for the same request.
 */
export async function hasSubmissionReplay(
  db: TxClient,
  input: { chapterId: string; memberId: string; requestId: string },
): Promise<boolean> {
  if (!validRequestId(input.requestId)) return false;
  return (await findIdempotentEnvelope(db, { ...input, sourceEvent: "submission.submit" })) !== null;
}

async function allowDraftHeadReopen(tx: TxClient, draftId: string): Promise<void> {
  await tx.$executeRaw(
    Prisma.sql`SELECT set_config('profile_preservation.reopen_draft_id', ${draftId}, true)`,
  );
}

async function archiveLegacyDraftConflict(
  tx: TxClient,
  input: ProfileDraftWriteInput,
  head: { id: string; revision: number; state: string } | null,
): Promise<void> {
  if (!input.legacy) return;
  const previous = await findIdempotentEnvelope(tx, {
    ...input,
    sourceEvent: "draft.legacy_conflict",
  });
  if (previous) return;
  await appendProfileRevision(tx, {
    chapterId: input.chapterId,
    memberId: input.memberId,
    sourceEvent: "draft.legacy_conflict",
    envelope: buildPreservationEnvelope({
      entityKind: "DRAFT",
      entityId: head?.id ?? input.draftId ?? "no-draft-head",
      revision: head?.revision ?? 0,
      requestId: input.requestId,
      payload: {
        state: "CONFLICT",
        receivedDraftData: input.draftData,
        headState: head?.state ?? null,
      },
    }),
  });
}

async function archiveLegacySubmissionConflict(
  tx: TxClient,
  input: ProfileSubmissionWriteInput,
  head: { id: string; revision: number; state: string } | null,
): Promise<void> {
  if (!input.legacy) return;
  const previous = await findIdempotentEnvelope(tx, {
    ...input,
    sourceEvent: "submission.legacy_conflict",
  });
  if (previous) return;
  await appendProfileRevision(tx, {
    chapterId: input.chapterId,
    memberId: input.memberId,
    sourceEvent: "submission.legacy_conflict",
    envelope: buildPreservationEnvelope({
      entityKind: "SUBMISSION",
      entityId: head?.id ?? input.draftId ?? "no-draft-head",
      revision: head?.revision ?? 0,
      requestId: input.requestId,
      payload: {
        state: "CONFLICT",
        receivedProfileData: input.profileData,
        headState: head?.state ?? null,
      },
    }),
  });
}

/**
 * Serializes an editable draft write with the exact database lock used by the
 * legacy bridge. The single legacy draft row remains the head for old Prisma
 * `findUnique` and `ON CONFLICT(memberId)` clients. Prior payloads are
 * retained in the immutable ledger before an explicit next edit advances that
 * same row from a sealed state back to EDITING.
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
  const autosavePayload = { state: "EDITING", draftData: input.draftData };
  if (replay) {
    if (!sameCanonicalPayload(replay.payload, autosavePayload)) return conflict(replay.revision);
    return {
      ok: true,
      entityId: replay.entityId,
      revision: replay.revision,
      replayed: true,
    };
  }

  const head = await tx.profileDraft.findUnique({
    where: { memberId: input.memberId },
    select: { id: true, memberId: true, draftData: true, revision: true, state: true },
  });

  if (input.draftId && (!head || head.id !== input.draftId)) {
    await archiveLegacyDraftConflict(tx, input, head);
    return conflict(head?.revision ?? 0);
  }

  let draft: { id: string; revision: number };
  if (!head) {
    draft = await tx.profileDraft.create({
      data: {
        memberId: input.memberId,
        draftData: input.draftData as Prisma.InputJsonValue,
        revision: 1,
        state: "EDITING",
      },
      select: { id: true, revision: true },
    });
  } else if (head.state === "EDITING") {
    if (input.startNewDraft || (input.expectedRevision !== undefined && head.revision !== input.expectedRevision)) {
      await archiveLegacyDraftConflict(tx, input, head);
      return conflict(head.revision);
    }
    draft = await tx.profileDraft.update({
      where: { id: head.id },
      data: { draftData: input.draftData as Prisma.InputJsonValue, revision: head.revision + 1 },
      select: { id: true, revision: true },
    });
  } else {
    if (
      !input.startNewDraft ||
      input.draftId !== head.id ||
      input.expectedRevision !== head.revision
    ) {
      await archiveLegacyDraftConflict(tx, input, head);
      return conflict(head.revision);
    }
    await appendProfileRevision(tx, {
      chapterId: input.chapterId,
      memberId: input.memberId,
      sourceEvent: "draft.new",
      envelope: buildPreservationEnvelope({
        entityKind: "DRAFT",
        entityId: head.id,
        revision: head.revision,
        requestId: input.requestId,
        payload: { state: head.state, draftData: head.draftData },
      }),
    });
    await allowDraftHeadReopen(tx, head.id);
    draft = await tx.profileDraft.update({
      where: { id: head.id },
      data: {
        draftData: input.draftData as Prisma.InputJsonValue,
        state: "EDITING",
        revision: head.revision + 1,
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
      payload: autosavePayload,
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
    if (!sameCanonicalPayload(replay.payload, input.profileData)) return conflict(replay.revision);
    return {
      ok: true,
      submission: { id: replay.entityId, revision: replay.revision },
      created: false,
      replayed: true,
    };
  }

  const draft = await tx.profileDraft.findUnique({
    where: { memberId: input.memberId },
    select: { id: true, revision: true, state: true, draftData: true },
  });
  if (
    (input.draftId && (!draft || draft.id !== input.draftId)) ||
    (draft && draft.state !== "EDITING") ||
    (draft && input.expectedDraftRevision !== undefined && draft.revision !== input.expectedDraftRevision)
  ) {
    await archiveLegacySubmissionConflict(tx, input, draft);
    return conflict(draft?.revision ?? 0);
  }

  let profile = await tx.memberProfile.findUnique({
    where: { memberId: input.memberId },
    select: { id: true },
  });
  if (!profile) {
    const member = await tx.member.findUnique({
      where: { id: input.memberId },
      select: { firstName: true, lastName: true },
    });
    if (!member) throw new Error("Cannot create a profile for a missing member");
    profile = await tx.memberProfile.create({
      data: {
        memberId: input.memberId,
        displayFirstName: member.firstName,
        displayLastName: member.lastName,
      },
      select: { id: true },
    });
  }
  const pending = await tx.profileSubmission.findFirst({
    where: { memberId: input.memberId, status: "PENDING" },
    orderBy: { submittedAt: "desc" },
    select: { id: true, revision: true, submittedData: true },
  });
  if (pending) {
    await appendProfileRevision(tx, {
      chapterId: input.chapterId,
      memberId: input.memberId,
      sourceEvent: "submission.supersede",
      submissionId: pending.id,
      envelope: buildPreservationEnvelope({
        entityKind: "SUBMISSION",
        entityId: pending.id,
        revision: pending.revision,
        requestId: input.requestId,
        payload: pending.submittedData,
      }),
    });
  }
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
