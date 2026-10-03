import { createHash } from "node:crypto";
import { z } from "zod";
import { createChapterSchema } from "@/lib/validations/chapter";
import { signupSchema } from "@/lib/validations/signup";

export const CHAPTER_PROVISIONING_CONTRACT_VERSION = "B20_CHAPTER_PROVISIONING_V1" as const;
export const CHAPTER_PROVISIONING_LOCK_VERSION = "B20_CHAPTER_PROVISIONING_LOCK_V1" as const;

const scopeSchema = z.object({
  kind: z.enum(["ADMIN_USER", "ONBOARDING_ATTEMPT"]),
  id: z.string().trim().min(1).max(128),
}).strict();

const signupHashSchema = signupSchema.transform((signup) => ({
  memberBandId: signup.memberBandId,
  chapterName: signup.chapterName,
  adminEmail: signup.adminEmail.toLowerCase(),
  meetingDay: signup.meetingDay,
  skipLtSetup: signup.skipLtSetup,
  ltRoleCount: signup.skipLtSetup ? 0 : (signup.ltRoleCount ?? 0),
  adminFirstName: signup.adminFirstName,
  adminLastName: signup.adminLastName,
}));

const commandSchema = z.object({
  creationRequestId: z.string().uuid(),
  input: createChapterSchema.strict(),
  signup: signupHashSchema.optional(),
}).strict();

export type ChapterProvisioningScope = z.output<typeof scopeSchema>;
export type ChapterProvisioningAuthority =
  | Readonly<{ kind: "ADMIN_USER"; userId: string }>
  | Readonly<{ kind: "ONBOARDING_ATTEMPT"; attemptId: string; capabilitySecret: string }>;
export type AcceptedSignupProvisioningData = z.output<typeof signupHashSchema>;
const sanitizedResultSchema = z.object({
  chapterId: z.string().min(1),
  slug: z.string().min(1),
  roleDefaultVersionId: z.string().min(1),
  roleCount: z.number().int().min(0),
  mappingCount: z.number().int().min(0),
  pendingOnboardingId: z.string().uuid().optional(),
}).strict();
export type SanitizedChapterProvisioningResult = Readonly<z.output<typeof sanitizedResultSchema>>;

export type ChapterProvisioningCommand = Readonly<{
  creationRequestId: string;
  input: z.output<typeof createChapterSchema>;
  signup?: AcceptedSignupProvisioningData;
  requestHash: string;
}>;

export type ChapterProvisioningRequest = Readonly<ChapterProvisioningCommand & {
  scope: ChapterProvisioningScope;
}>;

export class ChapterProvisioningContractError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "ChapterProvisioningContractError";
  }
}

/**
 * Receipt results contain operational IDs only. An onboarding replay needs the
 * one exact pending-onboarding row to reissue its capability cookie; a direct
 * admin creation must never carry that onboarding-only pointer.
 */
export function validateSanitizedChapterProvisioningResult(
  scope: ChapterProvisioningScope,
  value: unknown,
): SanitizedChapterProvisioningResult {
  let result: SanitizedChapterProvisioningResult;
  try {
    result = sanitizedResultSchema.parse(value);
  } catch (error) {
    if (error instanceof z.ZodError) throw contractError(error);
    throw error;
  }
  if (scope.kind === "ONBOARDING_ATTEMPT" && !result.pendingOnboardingId) {
    throw new ChapterProvisioningContractError("An onboarding provisioning receipt requires pendingOnboardingId");
  }
  if (scope.kind === "ADMIN_USER" && result.pendingOnboardingId) {
    throw new ChapterProvisioningContractError("An admin provisioning receipt must not include onboarding state");
  }
  return result;
}

type CanonicalValue = null | boolean | number | string | readonly CanonicalValue[] | { readonly [key: string]: CanonicalValue };

function canonicalJson(value: CanonicalValue): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new ChapterProvisioningContractError("Provisioning request contains a non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const objectValue = value as { readonly [key: string]: CanonicalValue };
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(",")}}`;
}

function asCanonicalValue(value: unknown): CanonicalValue {
  if (value === null || typeof value === "boolean" || typeof value === "string" || typeof value === "number") return value;
  if (Array.isArray(value)) return value.map(asCanonicalValue);
  if (typeof value === "object") {
    const result: Record<string, CanonicalValue> = {};
    for (const [key, entry] of Object.entries(value)) result[key] = asCanonicalValue(entry);
    return result;
  }
  throw new ChapterProvisioningContractError("Provisioning request contains a non-JSON value");
}

function contractError(error: z.ZodError): ChapterProvisioningContractError {
  const paths = error.issues.map((issue) => issue.path.join(".") || "request").join(", ");
  return new ChapterProvisioningContractError(`Invalid chapter provisioning request: ${paths}`);
}

/**
 * Stable request bytes exclude the retry key and authenticated scope: those form
 * the receipt/advisory-lock identity, while this hash detects a changed create
 * body for the same identity.
 */
export function canonicalizeProvisioningRequest(request: Pick<ChapterProvisioningCommand, "input" | "signup">): string {
  return canonicalJson(asCanonicalValue({
    version: CHAPTER_PROVISIONING_CONTRACT_VERSION,
    input: request.input,
    signup: request.signup ?? null,
  }));
}

export function hashChapterProvisioningRequest(request: Pick<ChapterProvisioningCommand, "input" | "signup">): string {
  return createHash("sha256").update(canonicalizeProvisioningRequest(request)).digest("hex");
}

/** Parses the external command. Authority is server-derived separately, never client supplied. */
export function parseChapterProvisioningCommand(value: unknown): ChapterProvisioningCommand {
  let parsed: z.output<typeof commandSchema>;
  try {
    parsed = commandSchema.parse(value);
  } catch (error) {
    if (error instanceof z.ZodError) throw contractError(error);
    throw error;
  }
  const input = parsed.input;
  const signup = parsed.signup;
  if (signup && (input.name !== signup.chapterName
    || input.memberBandId !== signup.memberBandId
    || input.meetingDay !== signup.meetingDay)) {
    throw new ChapterProvisioningContractError("Signup context must agree with the chapter fields it will provision");
  }
  return {
    creationRequestId: parsed.creationRequestId,
    input,
    ...(signup ? { signup } : {}),
    requestHash: hashChapterProvisioningRequest({ input, ...(signup ? { signup } : {}) }),
  };
}

/** Converts only server-created authority to the durable receipt/advisory-lock scope. */
export function bindChapterProvisioningAuthority(
  command: ChapterProvisioningCommand,
  authority: ChapterProvisioningAuthority,
): ChapterProvisioningRequest {
  const scopeInput = authority.kind === "ADMIN_USER"
    ? { kind: authority.kind, id: authority.userId }
    : { kind: authority.kind, id: authority.attemptId };
  if (authority.kind === "ONBOARDING_ATTEMPT" && authority.capabilitySecret.trim().length === 0) {
    throw new ChapterProvisioningContractError("A persisted onboarding attempt requires a server-only capability");
  }

  try {
    return { ...command, scope: scopeSchema.parse(scopeInput) };
  } catch (error) {
    if (error instanceof z.ZodError) throw contractError(error);
    throw error;
  }
}

/** Identity acquired with a transaction-scoped advisory lock before receipt lookup or slug reservation. */
export function provisioningAdvisoryLockIdentity(input: Pick<ChapterProvisioningRequest, "scope" | "creationRequestId">): string {
  return [CHAPTER_PROVISIONING_LOCK_VERSION, input.scope.kind, input.scope.id, input.creationRequestId].join(":");
}

export type ProvisioningReceiptDecision =
  | Readonly<{ state: "CREATE" }>
  | Readonly<{ state: "REPLAY"; result: SanitizedChapterProvisioningResult }>
  | Readonly<{ state: "CONFLICT"; status: 409 }>;

/** Makes same-key replay and changed-body conflict explicit before any side effect. */
export function decideProvisioningReceipt(
  receipt: Readonly<{ requestHash: string; result: SanitizedChapterProvisioningResult }> | null,
  requestHash: string,
): ProvisioningReceiptDecision {
  if (!receipt) return { state: "CREATE" };
  if (receipt.requestHash !== requestHash) return { state: "CONFLICT", status: 409 };
  return { state: "REPLAY", result: receipt.result };
}
