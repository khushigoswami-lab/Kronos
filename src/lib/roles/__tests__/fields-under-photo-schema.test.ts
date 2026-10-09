import { describe, expect, it } from "vitest";
import { updateRoleFieldsUnderPhotoSchema, updateRoleDefinitionSchema } from "../role-definition-mutations";

describe("stored fields have only five effective combinations", () => {
  it.each([null, {}, { role: true }, { category: true }, { company: true }, { category: true, company: true }, { role: false, category: false, company: true }])("accepts and preserves %j", (fieldsUnderPhoto) => {
    expect(updateRoleFieldsUnderPhotoSchema.parse({ fieldsUnderPhoto })).toEqual({ fieldsUnderPhoto });
  });
  it.each([{ role: true, category: true }, { role: true, company: true }, { role: true, category: true, company: true }, { unknown: true }, { company: 1 }, { role: "false" }, { category: null }, []])("rejects %j", (fieldsUnderPhoto) => {
    expect(updateRoleFieldsUnderPhotoSchema.safeParse({ fieldsUnderPhoto }).success).toBe(false);
  });
  it("rejects missing and mixed fields in the dedicated mutation schema", () => {
    for (const body of [{}, { fieldsUnderPhoto: {}, name: "No" }, { fieldsUnderPhoto: {}, actorUserId: "No" }]) expect(updateRoleFieldsUnderPhotoSchema.safeParse(body).success).toBe(false);
  });
  it("retains mixed fields in the privileged schema", () => {
    expect(updateRoleDefinitionSchema.parse({ name: "Team", fieldsUnderPhoto: {} })).toEqual({ name: "Team", fieldsUnderPhoto: {} });
  });
});
