import { z } from "zod";

export type RoleLinkMapping = { slideId: string; templateKey: string; displayOrder: number; displayMode: "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "COMPANY_ONLY" | "BLANK" };
export type MappingOperation = { roleId: string; expectedMappingRevision: number; mode: "add-if-unmapped" | "replace-confirmed"; mappings: RoleLinkMapping[] };
export type ApplyRoleSlideLinksInput = { idempotencyKey: string; previewToken: string; operations: MappingOperation[]; confirmedRoleIds: string[] };
export type PreviewRoleSlideLinksInput = { roleIds?: string[]; intent: "onboarding" | "manual"; draftOperations?: MappingOperation[]; confirmedRoleIds?: string[] };
const roleIds = z.array(z.string().uuid()).max(100).refine((ids) => new Set(ids).size === ids.length, "Duplicate role ID");
const mapping = z.object({
  slideId: z.string().min(1).max(160).regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/).refine((key) => !z.string().uuid().safeParse(key).success, "Use a logical slide key"),
  // Registry semantics are checked after receipt replay. Retained receipts must
  // remain replayable even after a renderer is removed from the current registry.
  templateKey: z.string().min(1).max(64), displayOrder: z.number().int().min(0),
  displayMode: z.enum(["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"]),
}).strict();
const operation = z.object({
  roleId: z.string().uuid(), expectedMappingRevision: z.number().int().min(0),
  mode: z.enum(["add-if-unmapped", "replace-confirmed"]), mappings: z.array(mapping).max(500),
}).strict();
const batch = z.object({ operations: z.array(operation).min(1).max(100), confirmedRoleIds: roleIds }).superRefine((input, context) => {
  const fail = (message: string) => context.addIssue({ code: "custom", message });
  if (new Set(input.operations.map((entry) => entry.roleId)).size !== input.operations.length) fail("Duplicate role ID");
  const keys = input.operations.flatMap((entry) => entry.mappings.map((row) => row.slideId));
  if (keys.length > 500) fail("A batch may contain at most 500 mapping rows");
  if (new Set(keys).size !== keys.length) fail("Each slide may belong to only one role");
  const replacing = input.operations.filter((entry) => entry.mode === "replace-confirmed").map((entry) => entry.roleId);
  if (replacing.length !== input.confirmedRoleIds.length || replacing.some((id) => !input.confirmedRoleIds.includes(id))) fail("Confirm exactly the roles being replaced");
});
export const bulkApplyRequestSchema = batch.safeExtend({ idempotencyKey: z.string().uuid(), previewToken: z.string().min(1).max(32768) }).strict();
export const slideLinkPreviewRequestSchema = z.object({
  roleIds: roleIds.optional(), intent: z.enum(["onboarding", "manual"]),
  draftOperations: z.array(operation).min(1).max(100).optional(), confirmedRoleIds: roleIds.optional(),
}).strict().superRefine((input, context) => {
  if (input.draftOperations) {
    const result = batch.safeParse({ operations: input.draftOperations, confirmedRoleIds: input.confirmedRoleIds ?? [] });
    if (!result.success) for (const issue of result.error.issues) context.addIssue({ ...issue, path: ["draftOperations", ...issue.path] });
  } else if (input.confirmedRoleIds?.length) context.addIssue({ code: "custom", message: "Confirmations require draft operations" });
});
export const slideLinkUndoRequestSchema = z.object({ idempotencyKey: z.string().uuid() }).strict();
