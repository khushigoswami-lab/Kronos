import { describe, expect, it } from "vitest";
import { resolveProfileReviewApprovalRoles } from "../profile-review-policy";

describe("resolveProfileReviewApprovalRoles", () => {
  it("defaults to VP when no chapter profile-review policy exists", () => {
    expect(resolveProfileReviewApprovalRoles({})).toEqual(["vp"]);
  });

  it("treats an explicit empty policy as a deliberate removal of VP approval", () => {
    expect(
      resolveProfileReviewApprovalRoles({ permissions: { profileApprovalRoles: [] } }),
    ).toEqual([]);
  });

  it("normalizes the vice-president alias and supports the legacy direct setting", () => {
    expect(
      resolveProfileReviewApprovalRoles({ profileReviewApprovalRoles: ["vice-president", "showrunner"] }),
    ).toEqual(["vp", "showrunner"]);
  });

  it("uses the canonical chapter policy when a legacy nested value is also present", () => {
    expect(
      resolveProfileReviewApprovalRoles({
        profileReviewApprovalRoles: ["showrunner"],
        permissions: { profileApprovalRoles: ["vp"] },
      }),
    ).toEqual(["showrunner"]);
  });
});
