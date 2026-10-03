import { createHash } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { reserveChapterSlugForCreate } from "@/lib/chapter-access";
import { memberBandUpperBound } from "@/lib/validations/member-bands";
import {
  bindOnboardingAttemptRequest,
  derivePendingOnboardingSecret,
  type OnboardingAttemptRecord,
} from "@/lib/billing/onboarding-attempt";
import {
  bindChapterProvisioningAuthority,
  decideProvisioningReceipt,
  provisioningAdvisoryLockIdentity,
  validateSanitizedChapterProvisioningResult,
  type ChapterProvisioningAuthority,
  type ChapterProvisioningCommand,
  type ChapterProvisioningRequest,
  type ChapterProvisioningScope,
  type SanitizedChapterProvisioningResult,
} from "./chapter-provisioning-contract";
import { copyActiveRoleDefaults } from "./role-default-versions";

export const CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE = "CHAPTER_PROVISIONED_SETUP" as const;
const DELIVERY_KEY_VERSION = "B20_CHAPTER_PROVISIONING_NOTIFICATION_V1" as const;

type ProvisioningTransaction = Prisma.TransactionClient;
type VerifiedAuthority = Readonly<{
  scope: ChapterProvisioningScope;
  recipientUserId: string | null;
  onboardingAttemptExpiresAt: Date | null;
}>;

export type ChapterProvisioningInitializerContext = Readonly<{
  tx: ProvisioningTransaction;
  chapterId: string;
  command: ChapterProvisioningCommand;
  authority: Extract<ChapterProvisioningAuthority, { kind: "ONBOARDING_ATTEMPT" }>;
  onboardingAttemptExpiresAt: Date;
}>;

export type TrustedOnboardingProvisioningInitializer = (
  context: ChapterProvisioningInitializerContext,
) => Promise<Readonly<{ kind: "ONBOARDING_ADMIN"; recipientUserId: string }>>;

export type ChapterProvisioningOutcome =
  | Readonly<{ state: "CREATED"; result: SanitizedChapterProvisioningResult }>
  | Readonly<{ state: "REPLAY"; result: SanitizedChapterProvisioningResult }>;

export class ChapterProvisioningError extends Error {
  constructor(message: string, readonly status: 400 | 401 | 403 | 409 | 503) {
    super(message);
    this.name = "ChapterProvisioningError";
  }
}

function asProvisioningError(error: unknown): never {
  if (error instanceof ChapterProvisioningError) throw error;
  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    throw new ChapterProvisioningError(error.message, error.status as 400 | 401 | 403 | 409 | 503);
  }
  throw error;
}

function isChapterSlugCollision(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : String(error.meta?.target ?? "");
  return target.toLowerCase().includes("slug");
}

async function acquireProvisioningLock(tx: ProvisioningTransaction, request: ChapterProvisioningRequest): Promise<void> {
  const identity = provisioningAdvisoryLockIdentity(request);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity}, 0))`;
}

async function verifyAndBindAuthority(
  tx: ProvisioningTransaction,
  request: ChapterProvisioningRequest,
  authority: ChapterProvisioningAuthority,
  now: Date,
): Promise<VerifiedAuthority> {
  if (authority.kind === "ADMIN_USER") {
    const actors = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "User"
      WHERE "id" = ${authority.userId}
        AND "role" = 'SUPER_ADMIN'::"UserRole"
        AND "status" = 'ACTIVE'::"UserStatus"
        AND "activationPending" = false
      FOR UPDATE`;
    if (actors.length !== 1) throw new ChapterProvisioningError("Active platform administrator authority is required.", 403);
    return { scope: request.scope, recipientUserId: authority.userId, onboardingAttemptExpiresAt: null };
  }

  const attempts = await tx.$queryRaw<OnboardingAttemptRecord[]>`
    SELECT "id", "capabilityHash", "expiresAt", "revokedAt", "creationRequestId", "acceptedRequestHash", "createdAt"
    FROM "OnboardingAttempt" WHERE "id" = ${authority.attemptId} FOR UPDATE`;
  const attempt = attempts[0];
  if (!attempt) throw new ChapterProvisioningError("Onboarding authority is unavailable.", 401);
  let accepted: { creationRequestId: string; acceptedRequestHash: string };
  try {
    accepted = bindOnboardingAttemptRequest(attempt, authority.capabilitySecret, {
      creationRequestId: request.creationRequestId,
      requestHash: request.requestHash,
    }, now);
  } catch (error) {
    asProvisioningError(error);
  }
  if (attempt.creationRequestId === null) {
    await tx.onboardingAttempt.update({
      where: { id: attempt.id },
      data: accepted,
    });
  }
  return { scope: request.scope, recipientUserId: null, onboardingAttemptExpiresAt: attempt.expiresAt };
}

async function verifyOnboardingInitializerResult(
  tx: ProvisioningTransaction,
  request: ChapterProvisioningRequest,
  authority: Extract<ChapterProvisioningAuthority, { kind: "ONBOARDING_ATTEMPT" }>,
  chapterId: string,
  onboardingAttemptExpiresAt: Date,
  initializer: TrustedOnboardingProvisioningInitializer,
): Promise<Readonly<{ recipientUserId: string; pendingOnboardingId: string }>> {
  const initialized = await initializer({ tx, chapterId, command: request, authority, onboardingAttemptExpiresAt });
  if (initialized.kind !== "ONBOARDING_ADMIN") throw new ChapterProvisioningError("Onboarding initialization returned an unsupported recipient.", 409);
  const admin = await tx.user.findUnique({
    where: { id: initialized.recipientUserId },
    select: { id: true, role: true, chapterId: true, status: true, activationPending: true },
  });
  if (!admin || admin.role !== "CHAPTER_ADMIN" || admin.chapterId !== chapterId || admin.status !== "INACTIVE" || !admin.activationPending) {
    throw new ChapterProvisioningError("Onboarding initialization did not create the required inactive chapter admin.", 409);
  }
  const pendingRows = await tx.pendingOnboarding.findMany({
    where: { chapterId, adminUserId: admin.id, status: "PENDING" },
    select: { id: true, customerEmail: true, capabilityHash: true, acceptedPlanHash: true, expiresAt: true },
  });
  if (pendingRows.length !== 1) throw new ChapterProvisioningError("Onboarding initialization did not create one pending purchase handoff.", 409);
  const pending = pendingRows[0];
  const expectedCapabilityHash = createHash("sha256")
    .update(derivePendingOnboardingSecret(authority, pending.id))
    .digest("hex");
  if (pending.customerEmail !== request.signup?.adminEmail
    || pending.acceptedPlanHash !== request.requestHash
    || pending.capabilityHash !== expectedCapabilityHash
    || pending.expiresAt > onboardingAttemptExpiresAt) {
    throw new ChapterProvisioningError("Onboarding initialization did not retain the accepted request binding.", 409);
  }
  return { recipientUserId: admin.id, pendingOnboardingId: pending.id };
}

async function createFreshChapter(
  tx: ProvisioningTransaction,
  command: ChapterProvisioningCommand,
  now: Date,
): Promise<Readonly<{ id: string; slug: string }>> {
  const slug = await reserveChapterSlugForCreate(tx, command.input.name);
  return tx.chapter.create({
    data: {
      name: command.input.name,
      slug,
      membershipFee: command.input.membershipFee,
      currency: command.input.currency,
      timezone: command.input.timezone,
      meetingDay: command.input.meetingDay,
      seatCeiling: memberBandUpperBound(command.input.memberBandId),
      settings: command.input.settings as Prisma.InputJsonValue,
      ...(command.signup ? {
        ltRoleCount: command.signup.ltRoleCount,
        ltSetupSkippedAt: command.signup.skipLtSetup ? now : null,
      } : {}),
    },
    select: { id: true, slug: true },
  });
}

async function provisionInTransaction(
  tx: ProvisioningTransaction,
  input: Readonly<{
    command: ChapterProvisioningCommand;
    authority: ChapterProvisioningAuthority;
    initializer?: TrustedOnboardingProvisioningInitializer;
    now: Date;
  }>,
): Promise<ChapterProvisioningOutcome> {
  const request = bindChapterProvisioningAuthority(input.command, input.authority);
  if (input.authority.kind === "ADMIN_USER" && input.command.signup) {
    throw new ChapterProvisioningError("Direct platform administration cannot supply onboarding signup data.", 400);
  }
  if (input.authority.kind === "ONBOARDING_ATTEMPT" && (!input.command.signup || !input.initializer)) {
    throw new ChapterProvisioningError("Onboarding provisioning requires accepted signup data and its trusted initializer.", 400);
  }
  await acquireProvisioningLock(tx, request);
  const verified = await verifyAndBindAuthority(tx, request, input.authority, input.now);
  const existing = await tx.chapterProvisioningReceipt.findUnique({
    where: {
      scopeKind_scopeId_requestId: {
        scopeKind: request.scope.kind,
        scopeId: request.scope.id,
        requestId: request.creationRequestId,
      },
    },
    select: { requestHash: true, resultJson: true },
  });
  const decision = decideProvisioningReceipt(existing ? {
    requestHash: existing.requestHash,
    result: validateSanitizedChapterProvisioningResult(request.scope, existing.resultJson),
  } : null, request.requestHash);
  if (decision.state === "CONFLICT") throw new ChapterProvisioningError("Chapter creation request changed. Start a new request.", 409);
  if (decision.state === "REPLAY") return { state: "REPLAY", result: decision.result };

  const chapter = await createFreshChapter(tx, input.command, input.now);
  const copied = await copyActiveRoleDefaults(tx, chapter.id);
  let recipientUserId = verified.recipientUserId;
  let pendingOnboardingId: string | undefined;
  if (input.authority.kind === "ONBOARDING_ATTEMPT") {
    const initialized = await verifyOnboardingInitializerResult(
      tx, request, input.authority, chapter.id, verified.onboardingAttemptExpiresAt!, input.initializer!,
    );
    recipientUserId = initialized.recipientUserId;
    pendingOnboardingId = initialized.pendingOnboardingId;
  }
  if (!recipientUserId) throw new ChapterProvisioningError("Provisioning did not resolve a notification recipient.", 409);
  const result = validateSanitizedChapterProvisioningResult(request.scope, {
    chapterId: chapter.id,
    slug: chapter.slug,
    roleDefaultVersionId: copied.versionId,
    roleCount: copied.roleCount,
    mappingCount: copied.mappingCount,
    ...(pendingOnboardingId ? { pendingOnboardingId } : {}),
  });
  const receipt = await tx.chapterProvisioningReceipt.create({
    data: {
      scopeKind: request.scope.kind,
      scopeId: request.scope.id,
      requestId: request.creationRequestId,
      requestHash: request.requestHash,
      chapterId: chapter.id,
      defaultVersionId: copied.versionId,
      resultJson: result as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  await tx.chapterProvisioningNotification.create({
    data: {
      receiptId: receipt.id,
      template: CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE,
      recipientUserId,
      deliveryKey: `${DELIVERY_KEY_VERSION}:${receipt.id}:${CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE}`,
    },
  });
  return { state: "CREATED", result };
}

/**
 * Creates one new chapter from the currently published role-default snapshot.
 * It never sends email: it only records a uniquely keyed PENDING outbox row.
 */
export async function provisionChapterOnce(input: Readonly<{
  prisma: PrismaClient;
  command: ChapterProvisioningCommand;
  authority: ChapterProvisioningAuthority;
  initializer?: TrustedOnboardingProvisioningInitializer;
  now?: Date;
}>): Promise<ChapterProvisioningOutcome> {
  const now = input.now ?? new Date();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await input.prisma.$transaction((tx) => provisionInTransaction(tx, {
        command: input.command,
        authority: input.authority,
        initializer: input.initializer,
        now,
      }));
    } catch (error) {
      if (!isChapterSlugCollision(error) || attempt === 2) {
        if (isChapterSlugCollision(error)) throw new ChapterProvisioningError("Could not reserve a unique chapter slug. Retry the request.", 409);
        throw error;
      }
    }
  }
  throw new ChapterProvisioningError("Could not reserve a unique chapter slug. Retry the request.", 409);
}
