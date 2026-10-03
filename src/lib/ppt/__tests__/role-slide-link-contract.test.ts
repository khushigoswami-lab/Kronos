import { describe, expect, it } from "vitest";
import { bulkApplyRequestSchema, slideLinkPreviewRequestSchema, slideLinkUndoRequestSchema, type MappingOperation } from "../role-slide-link-contract";

const uuid = (index: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`;
const operation = (index: number, rows = 1): MappingOperation => ({ roleId: uuid(index), expectedMappingRevision: 4, mode: "add-if-unmapped", mappings: Array.from({ length: rows }, (_, ordinal) => ({ slideId: `slide_fixture_${index}_${ordinal}`, templateKey: "sponsor_card", displayMode: "ROLE_TITLE", displayOrder: ordinal })) });
const request = (operations = [operation(1)]) => ({ idempotencyKey: uuid(999), previewToken: "server-signed-preview", operations, confirmedRoleIds: [] });

describe("bounded complete role-slide batch requests", () => {
  it("accepts all27 roles together and an exact100-role/500-row operation", () => {
    expect(bulkApplyRequestSchema.safeParse(request(Array.from({ length: 27 }, (_, index) => operation(index + 1)))).success).toBe(true);
    const result = bulkApplyRequestSchema.safeParse(request(Array.from({ length: 100 }, (_, index) => operation(index + 1, 5))));
    expect(result.success).toBe(true); if (result.success) expect(result.data.operations).toHaveLength(100);
  });
  it.each([
    request(Array.from({ length: 101 }, (_, index) => operation(index + 1))),
    request([operation(1, 500), operation(2)]),
    request([operation(1), operation(1)]),
    request([{ ...operation(1), mappings: [operation(1).mappings[0], operation(1).mappings[0]] }]),
    request([operation(1), { ...operation(2), mappings: operation(1).mappings }]),
    request([{ ...operation(1), roleId: "role-row-label" }]),
    request([{ ...operation(1), expectedMappingRevision: -1 }]),
    request([{ ...operation(1), expectedMappingRevision: 1.5 }]),
    request([{ ...operation(1), mode: "replace-all" } as unknown as MappingOperation]),
    request([{ ...operation(1), mappings: [{ ...operation(1).mappings[0], displayOrder: -1 }] }]),
    request([{ ...operation(1), mappings: [{ ...operation(1).mappings[0], displayOrder: 1.5 }] }]),
    request([{ ...operation(1), mappings: [{ ...operation(1).mappings[0], slideId: uuid(54) }] }]),
    { ...request(), chapterId: uuid(44) },
    { ...request(), actorUserId: uuid(45) },
    { ...request(), idempotencyKey: "replay-key" },
    { ...request(), previewToken: "" },
    request([]),
  ])("rejects invalid or ambiguous batch input without silently truncating it", (body) => {
    expect(bulkApplyRequestSchema.safeParse(body).success).toBe(false);
  });
  it("requires exact replacement confirmations and permits an empty non-PPT mapping set", () => {
    const replace = { ...operation(1), mode: "replace-confirmed", mappings: [] };
    expect(bulkApplyRequestSchema.safeParse(request([replace as MappingOperation])).success).toBe(false);
    expect(bulkApplyRequestSchema.safeParse({ ...request([replace as MappingOperation]), confirmedRoleIds: [uuid(1)] }).success).toBe(true);
    expect(bulkApplyRequestSchema.safeParse({ ...request([replace as MappingOperation]), confirmedRoleIds: [uuid(2)] }).success).toBe(false);
  });
  it("defers registry validation until after accepted-receipt lookup so historical replay remains possible", () => {
    const body = request([{ ...operation(1), mappings: [{ ...operation(1).mappings[0], templateKey: "retained_previous_renderer" }] }]);
    expect(bulkApplyRequestSchema.safeParse(body).success).toBe(true);
  });
});

describe("bounded read-only preview/undo requests", () => {
  it("distinguishes missing role IDs from an explicit empty selection", () => {
    expect(slideLinkPreviewRequestSchema.parse({ intent: "manual" }).roleIds).toBeUndefined();
    expect(slideLinkPreviewRequestSchema.parse({ intent: "manual", roleIds: [] }).roleIds).toEqual([]);
  });
  it.each([
    { intent: "manual", roleIds: Array.from({ length: 101 }, (_, index) => uuid(index)) },
    { intent: "manual", roleIds: [uuid(1), uuid(1)] },
    { intent: "manual", roleIds: ["foreign-label"] },
    { intent: "silent-sync" },
    { intent: "manual", memberIds: [uuid(1)] },
    { intent: "manual", draftOperations: [operation(1), operation(1)] },
  ])("rejects invalid preview scopes", (body) => expect(slideLinkPreviewRequestSchema.safeParse(body).success).toBe(false));
  it("requires only the undo key; actor/chapter/preimage cannot be supplied by the client", () => {
    expect(slideLinkUndoRequestSchema.safeParse({ idempotencyKey: uuid(1) }).success).toBe(true);
    expect(slideLinkUndoRequestSchema.safeParse({ idempotencyKey: uuid(1), beforeMappings: [] }).success).toBe(false);
    expect(slideLinkUndoRequestSchema.safeParse({ idempotencyKey: "label" }).success).toBe(false);
  });
});
