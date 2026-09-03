// Unit tests for the photo / upload path resolvers, resolveSubtitle, and buildSlideData.
//
// Why this exists: in production the app container writes uploads to
// /app/uploads (UPLOAD_DIR) but the PPT service mounts the same volume
// at /app/uploads. The legacy member-photos volume lives under
// /app/public/uploads/members. The resolvers need to map URL prefixes to
// the correct on-disk location.
//
//   /uploads/...        → process.cwd() + /uploads/...   (no public/)
//   /member-photos/...  → process.cwd() + /public/member-photos/...

import { describe, it, expect } from "vitest";
import path from "path";
import { resolvePhotoPath, resolveUploadPath, resolveSubtitle, buildSlideData, type MemberForSlide } from "./types";

// ── Shared test fixture ──────────────────────────────────────────────────────

function makeMember(overrides: Partial<MemberForSlide> & { profileOverrides?: Record<string, unknown> } = {}): MemberForSlide {
  const { profileOverrides, ...memberOverrides } = overrides;
  const profile = profileOverrides === null
    ? null
    : {
        memberPhotoUrl: null,
        companyLogoUrl: null,
        companyName: "Acme Corp",
        presentingCategory: "Technology",
        bniCategory: null,
        productServiceVideo: null,
        displayFirstName: null,
        displayLastName: null,
        ...(profileOverrides ?? {}),
      };
  return {
    firstName: "Jane",
    lastName: "Doe",
    company: "Acme Corp",
    category: "Technology",
    subRoleTitle: null,
    profile,
    ...memberOverrides,
  };
}

describe("resolvePhotoPath", () => {
  it("strips the public/ segment for /uploads/ URLs", () => {
    const result = resolvePhotoPath("/uploads/c/m/photo-v1.jpg");
    expect(result).toBe(path.join(process.cwd(), "/uploads/c/m/photo-v1.jpg"));
    expect(result).not.toContain(`${path.sep}public${path.sep}`);
  });

  it("keeps the public/ segment for /member-photos/ URLs (legacy mount)", () => {
    const result = resolvePhotoPath("/member-photos/foo.jpg");
    expect(result).toBe(
      path.join(process.cwd(), "public", "/member-photos/foo.jpg"),
    );
  });

  it("returns the raw value for non-public URLs (e.g. http://...)", () => {
    expect(resolvePhotoPath("https://cdn.example.com/x.jpg")).toBe(
      "https://cdn.example.com/x.jpg",
    );
  });

  it("returns empty string for null / undefined / empty", () => {
    expect(resolvePhotoPath(null)).toBe("");
    expect(resolvePhotoPath(undefined)).toBe("");
    expect(resolvePhotoPath("")).toBe("");
  });

  it.each([
    "/uploads/../../etc/passwd",
    "/uploads/chapter/../secret.jpg",
    "/uploads/chapter\\secret.jpg",
  ])("rejects a non-canonical upload URL: %s", (unsafeUrl) => {
    expect(() => resolvePhotoPath(unsafeUrl)).toThrow("Invalid PPT asset path");
  });
});

describe("resolveUploadPath", () => {
  it("strips the public/ segment for /uploads/ URLs", () => {
    const result = resolveUploadPath("/uploads/c/m/video-v1.mp4");
    expect(result).toBe(path.join(process.cwd(), "/uploads/c/m/video-v1.mp4"));
    expect(result).not.toContain(`${path.sep}public${path.sep}`);
  });

  it("returns the raw value for non-/uploads/ URLs", () => {
    expect(resolveUploadPath("https://cdn.example.com/v.mp4")).toBe(
      "https://cdn.example.com/v.mp4",
    );
  });

  it("returns empty string for null / undefined / empty", () => {
    expect(resolveUploadPath(null)).toBe("");
    expect(resolveUploadPath(undefined)).toBe("");
    expect(resolveUploadPath("")).toBe("");
  });

  it("rejects upload traversal", () => {
    expect(() => resolveUploadPath("/uploads/../secret.mp4")).toThrow(
      "Invalid PPT asset path",
    );
  });
});

// ── resolveSubtitle — BLANK display mode ─────────────────────────────────────

describe("resolveSubtitle — BLANK mode", () => {
  it("returns empty string regardless of member data", () => {
    const member = makeMember();
    expect(resolveSubtitle(member, "President", "BLANK")).toBe("");
  });

  it("returns empty string even when company and category are set", () => {
    const member = makeMember({
      profileOverrides: { companyName: "Acme Corp", presentingCategory: "Technology" },
    });
    expect(resolveSubtitle(member, "Door Open", "BLANK")).toBe("");
  });

  it("returns empty string even when subRoleTitle is set", () => {
    const member = makeMember({ subRoleTitle: "Custom Title" });
    expect(resolveSubtitle(member, "Leadership", "BLANK")).toBe("");
  });
});

// ── buildSlideData — BLANK display mode ──────────────────────────────────────

describe("buildSlideData single_person — BLANK mode", () => {
  it("sets subtitle, company, category, and role to empty strings", () => {
    const member = makeMember({
      profileOverrides: { companyName: "Acme Corp", presentingCategory: "Technology" },
    });
    const data = buildSlideData("single_person", [member], "President", "BLANK");
    expect(data.subtitle).toBe("");
    expect(data.company).toBe("");
    expect(data.category).toBe("");
    expect(data.role).toBe("");
  });

  it("still populates name and photo", () => {
    const member = makeMember({
      firstName: "Jane",
      lastName: "Doe",
      profileOverrides: { memberPhotoUrl: "/uploads/c/m/jane.jpg", companyName: "Corp" },
    });
    const data = buildSlideData("single_person", [member], "President", "BLANK");
    expect(data.name).toBe("Jane Doe");
    expect(typeof data.photo).toBe("string");
    expect(data.photo).not.toBe("");
  });
});

describe("buildSlideData multi_person — BLANK mode", () => {
  it("sets role to empty string for each person", () => {
    const members = [
      makeMember({ firstName: "Alice", lastName: "A", profileOverrides: { companyName: "Corp A" } }),
      makeMember({ firstName: "Bob", lastName: "B", profileOverrides: { companyName: "Corp B" } }),
    ];
    const data = buildSlideData("multi_person", members, "Leadership Team", "BLANK");
    const people = data.people as Array<{ name: string; role: string }>;
    expect(people).toHaveLength(2);
    for (const person of people) {
      expect(person.role).toBe("");
    }
  });
});

describe("buildSlideData champions_auto — BLANK mode", () => {
  it("sets company to empty string for each champion even when set", () => {
    const members = [
      makeMember({ firstName: "Alice", lastName: "A", profileOverrides: { companyName: "Corp A", presentingCategory: "Tech" } }),
      makeMember({ firstName: "Bob", lastName: "B", profileOverrides: { companyName: "Corp B", presentingCategory: "Law" } }),
    ];
    const data = buildSlideData("champions_auto", members, "Champion of the Month", "BLANK");
    const champions = data.members as Array<{ name: string; role: string; company: string }>;
    expect(champions).toHaveLength(2);
    for (const champion of champions) {
      expect(champion.company).toBe("");
    }
  });

  it("still populates name and photo under BLANK", () => {
    const member = makeMember({
      firstName: "Jane",
      lastName: "Doe",
      profileOverrides: { memberPhotoUrl: "/uploads/c/m/jane.jpg", companyName: "Corp" },
    });
    const data = buildSlideData("champions_auto", [member], "Champion of the Month", "BLANK");
    const champions = data.members as Array<{ name: string; photo: string }>;
    expect(champions[0].name).toBe("Jane Doe");
    expect(typeof champions[0].photo).toBe("string");
    expect(champions[0].photo).not.toBe("");
  });
});

describe("buildSlideData presenter_card — BLANK mode", () => {
  it("sets company and category to empty strings even when set", () => {
    const member = makeMember({
      profileOverrides: { companyName: "Acme Corp", presentingCategory: "Technology" },
    });
    const data = buildSlideData("presenter_card", [member], "Presenter", "BLANK");
    expect(data.company).toBe("");
    expect(data.category).toBe("");
  });

  it("still populates name and photo under BLANK", () => {
    const member = makeMember({
      firstName: "Jane",
      lastName: "Doe",
      profileOverrides: { memberPhotoUrl: "/uploads/c/m/jane.jpg", companyName: "Corp", presentingCategory: "Tech" },
    });
    const data = buildSlideData("presenter_card", [member], "Presenter", "BLANK");
    expect(data.name).toBe("Jane Doe");
    expect(typeof data.photo).toBe("string");
    expect(data.photo).not.toBe("");
  });
});
