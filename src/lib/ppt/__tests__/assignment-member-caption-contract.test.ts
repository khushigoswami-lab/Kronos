import { describe, expect, it } from "vitest";
import { buildSlideData, type MemberForSlide, type DisplayMode } from "../types";

function makeMember(
  overrides: Partial<MemberForSlide> & { profileOverrides?: Record<string, unknown> } = {}
): MemberForSlide {
  const { profileOverrides, ...memberOverrides } = overrides;
  const company = memberOverrides.company ?? "Acme Corp";
  const category = memberOverrides.category ?? "Technology";
  const profile =
    profileOverrides === null
      ? null
      : {
          memberPhotoUrl: "/uploads/chapters/test/photo.jpg",
          photoCropX: 12,
          photoCropY: 34,
          photoCropZoom: 1.25,
          companyLogoUrl: null,
          companyName: company,
          presentingCategory: category,
          bniCategory: null,
          productServiceVideo: null,
          displayFirstName: null,
          displayLastName: null,
          ...(profileOverrides ?? {}),
        };
  return {
    firstName: "Jane",
    lastName: "Doe",
    company,
    category,
    subRoleTitle: null,
    profile,
    ...memberOverrides,
  };
}

describe("HF02 Caption Contract — buildSlideData", () => {
  describe("single_person & side_by_side (count 1)", () => {
    describe("ROLE_TITLE mode", () => {
      it("shows member name plus resolved sub-role, and outputs empty company/category so these do not leak (single_person)", () => {
        const member = makeMember({
          firstName: "Jane",
          lastName: "Doe",
          company: "Acme Corp",
          category: "Technology",
          subRoleTitle: "Lead Coordinator",
          profileOverrides: {
            memberPhotoUrl: "/uploads/c/m/jane.jpg",
            photoCropX: 15,
            photoCropY: 25,
            photoCropZoom: 1.5,
            companyName: "Acme Corp",
            presentingCategory: "Technology",
          },
        });

        const data = buildSlideData("single_person", [member], "Membership Committee", "ROLE_TITLE");

        expect(data.name).toBe("Jane Doe");
        expect(data.role).toBe("Lead Coordinator");
        expect(data.subtitle).toBe("Lead Coordinator");
        expect(data.company).toBe("");
        expect(data.category).toBe("");
        expect(data.photo).toContain("jane.jpg");
        expect(data.photo_crop_x).toBe(15);
        expect(data.photo_crop_y).toBe(25);
        expect(data.photo_crop_zoom).toBe(1.5);
      });

      it("handles null vs intentional empty subRoleTitle in ROLE_TITLE mode without leaking company/category (single_person)", () => {
        const memberNull = makeMember({
          subRoleTitle: null,
          company: "Corp A",
          category: "Cat A",
        });
        const dataNull = buildSlideData("single_person", [memberNull], "President", "ROLE_TITLE");
        expect(dataNull.name).toBe("Jane Doe");
        expect(dataNull.role).toBe("");
        expect(dataNull.subtitle).toBe("");
        expect(dataNull.company).toBe("");
        expect(dataNull.category).toBe("");

        const memberEmpty = makeMember({
          subRoleTitle: "",
          company: "Corp B",
          category: "Cat B",
        });
        const dataEmpty = buildSlideData("single_person", [memberEmpty], "President", "ROLE_TITLE");
        expect(dataEmpty.name).toBe("Jane Doe");
        expect(dataEmpty.role).toBe("");
        expect(dataEmpty.subtitle).toBe("");
        expect(dataEmpty.company).toBe("");
        expect(dataEmpty.category).toBe("");
      });

      it("analogous side_by_side suppresses company and category under ROLE_TITLE", () => {
        const member = makeMember({
          subRoleTitle: "Vice President",
          company: "Acme Corp",
          category: "Technology",
        });

        const data = buildSlideData("side_by_side", [member], "Leadership Team", "ROLE_TITLE");

        expect(data.name).toBe("Jane Doe");
        expect(data.role).toBe("Vice President");
        expect(data.subtitle).toBe("Vice President");
        expect(data.company).toBe("");
        expect(data.category).toBe("");
        expect(data.photo_crop_x).toBe(12);
        expect(data.photo_crop_y).toBe(34);
        expect(data.photo_crop_zoom).toBe(1.25);
      });
    });

    describe("COMPANY_INFO mode", () => {
      it("preserves company and category when company is set (single_person)", () => {
        const member = makeMember({
          company: "Acme Corp",
          category: "Technology",
          profileOverrides: { companyName: "Acme Solutions", presentingCategory: "Tech Services" },
        });

        const data = buildSlideData("single_person", [member], "Member", "COMPANY_INFO");

        expect(data.name).toBe("Jane Doe");
        expect(data.company).toBe("Acme Solutions");
        expect(data.category).toBe("Tech Services");
        expect(data.subtitle).toBe("Acme Solutions");
        expect(data.role).toBe("");
      });

      it("falls back to category when company is empty (single_person)", () => {
        const member = makeMember({
          company: "",
          category: "General Practice",
          profileOverrides: {
            companyName: "",
            presentingCategory: "Dentistry",
          },
        });

        const data = buildSlideData("single_person", [member], "Member", "COMPANY_INFO");

        expect(data.name).toBe("Jane Doe");
        expect(data.company).toBe("");
        expect(data.category).toBe("Dentistry");
        expect(data.subtitle).toBe("Dentistry");
        expect(data.role).toBe("");
      });

      it("falls back to category in side_by_side when company is empty", () => {
        const member = makeMember({
          company: "",
          category: "Accounting",
          profileOverrides: { companyName: "", presentingCategory: "" },
        });

        const data = buildSlideData("side_by_side", [member], "Member", "COMPANY_INFO");

        expect(data.name).toBe("Jane Doe");
        expect(data.company).toBe("");
        expect(data.category).toBe("Accounting");
        expect(data.subtitle).toBe("Accounting");
        expect(data.role).toBe("");
      });
    });

    describe("COMPANY_ONLY mode", () => {
      it("outputs company and suppresses category and subtitle (single_person & side_by_side)", () => {
        const member = makeMember({
          company: "Acme Corp",
          category: "Technology",
          profileOverrides: { companyName: "Acme Global", presentingCategory: "IT" },
        });

        const singleData = buildSlideData("single_person", [member], "Sponsor", "COMPANY_ONLY");
        expect(singleData.name).toBe("Jane Doe");
        expect(singleData.company).toBe("Acme Global");
        expect(singleData.category).toBe("");
        expect(singleData.subtitle).toBe("");
        expect(singleData.role).toBe("");

        const sbsData = buildSlideData("side_by_side", [member], "Sponsor", "COMPANY_ONLY");
        expect(sbsData.name).toBe("Jane Doe");
        expect(sbsData.company).toBe("Acme Global");
        expect(sbsData.category).toBe("");
        expect(sbsData.subtitle).toBe("");
        expect(sbsData.role).toBe("");
      });
    });

    describe("MEMBER_NAME mode", () => {
      it("suppresses company, category, and subtitle (single_person & side_by_side)", () => {
        const member = makeMember({
          company: "Acme Corp",
          category: "Technology",
        });

        const singleData = buildSlideData("single_person", [member], "Speaker", "MEMBER_NAME");
        expect(singleData.name).toBe("Jane Doe");
        expect(singleData.company).toBe("");
        expect(singleData.category).toBe("");
        expect(singleData.subtitle).toBe("");
        expect(singleData.role).toBe("");

        const sbsData = buildSlideData("side_by_side", [member], "Speaker", "MEMBER_NAME");
        expect(sbsData.name).toBe("Jane Doe");
        expect(sbsData.company).toBe("");
        expect(sbsData.category).toBe("");
        expect(sbsData.subtitle).toBe("");
        expect(sbsData.role).toBe("");
      });
    });

    describe("BLANK mode", () => {
      it("suppresses company, category, role, and subtitle while preserving name/crop (single_person & side_by_side)", () => {
        const member = makeMember({
          company: "Acme Corp",
          category: "Technology",
        });

        const singleData = buildSlideData("single_person", [member], "Role", "BLANK");
        expect(singleData.name).toBe("Jane Doe");
        expect(singleData.company).toBe("");
        expect(singleData.category).toBe("");
        expect(singleData.role).toBe("");
        expect(singleData.subtitle).toBe("");
        expect(singleData.photo_crop_x).toBe(12);

        const sbsData = buildSlideData("side_by_side", [member], "Role", "BLANK");
        expect(sbsData.name).toBe("Jane Doe");
        expect(sbsData.company).toBe("");
        expect(sbsData.category).toBe("");
        expect(sbsData.role).toBe("");
        expect(sbsData.subtitle).toBe("");
        expect(sbsData.photo_crop_y).toBe(34);
      });
    });
  });

  describe("multi_person (count 1 & count 8)", () => {
    describe("top-level roleDisplayMode and assignment resolver (count 1)", () => {
      it("includes top-level roleDisplayMode equal to effective displayMode under ROLE_TITLE", () => {
        const member = makeMember({
          firstName: "Alice",
          lastName: "Smith",
          company: "Alice Co",
          category: "Finance",
          subRoleTitle: "Treasurer",
        });

        const data = buildSlideData("multi_person", [member], "Leadership Team", "ROLE_TITLE");

        expect(data.roleDisplayMode).toBe("ROLE_TITLE");
        expect(data.title).toBe("Leadership Team");
        const people = data.people as Array<{
          name: string;
          assignment: string;
          company: string;
          category: string;
          role: string;
          photo_crop_x: number | null;
        }>;
        expect(people).toHaveLength(1);
        expect(people[0].name).toBe("Alice Smith");
        expect(people[0].company).toBe("Alice Co");
        expect(people[0].category).toBe("Finance");
        expect(people[0].assignment).toBe("Treasurer");
        expect(people[0].role).toBe("Treasurer");
        expect(people[0].photo_crop_x).toBe(12);
      });

      it("assignment uses resolveRoleSubtitle exactly, without inventing parent-role fallback for null or empty subRoleTitle", () => {
        const memberNull = makeMember({
          firstName: "Bob",
          lastName: "Jones",
          company: "Bob Inc",
          category: "Real Estate",
          subRoleTitle: null,
        });

        const memberEmpty = makeMember({
          firstName: "Charlie",
          lastName: "Brown",
          company: "Charlie LLC",
          category: "Insurance",
          subRoleTitle: "",
        });

        const memberWhitespace = makeMember({
          firstName: "Diana",
          lastName: "Prince",
          company: "Amazon Corp",
          category: "Security",
          subRoleTitle: "   ",
        });

        const data = buildSlideData(
          "multi_person",
          [memberNull, memberEmpty, memberWhitespace],
          "Visitor Host Team",
          "ROLE_TITLE"
        );

        expect(data.roleDisplayMode).toBe("ROLE_TITLE");
        const people = data.people as Array<{
          name: string;
          assignment: string;
          company: string;
          category: string;
          role: string;
        }>;

        expect(people[0].assignment).toBe("");
        expect(people[0].role).toBe("");
        expect(people[0].company).toBe("Bob Inc");
        expect(people[0].category).toBe("Real Estate");

        expect(people[1].assignment).toBe("");
        expect(people[1].role).toBe("");
        expect(people[1].company).toBe("Charlie LLC");
        expect(people[1].category).toBe("Insurance");

        expect(people[2].assignment).toBe("");
        expect(people[2].role).toBe("");
        expect(people[2].company).toBe("Amazon Corp");
        expect(people[2].category).toBe("Security");
      });

      it("sets default top-level roleDisplayMode to COMPANY_INFO when omitted", () => {
        const member = makeMember({ company: "Acme", category: "Consulting" });
        const data = buildSlideData("multi_person", [member], "Team");
        expect(data.roleDisplayMode).toBe("COMPANY_INFO");
      });
    });

    describe("multi_person count 8 across all display modes", () => {
      function make8Members(): MemberForSlide[] {
        return Array.from({ length: 8 }, (_, i) =>
          makeMember({
            firstName: `Member${i + 1}`,
            lastName: `Last${i + 1}`,
            company: `Company ${i + 1}`,
            category: `Category ${i + 1}`,
            subRoleTitle: i === 0 ? "Coordinator" : i === 1 ? "" : null,
            profileOverrides: {
              memberPhotoUrl: `/uploads/photo_${i + 1}.jpg`,
              photoCropX: i * 5,
              photoCropY: i * 10,
              photoCropZoom: 1 + i * 0.1,
              companyName: `Company ${i + 1}`,
              presentingCategory: `Category ${i + 1}`,
            },
          })
        );
      }

      it.each([
        "ROLE_TITLE",
        "COMPANY_INFO",
        "COMPANY_ONLY",
        "MEMBER_NAME",
        "BLANK",
      ] as DisplayMode[])("handles count 8 under mode %s with distinct facts and roleDisplayMode", (mode) => {
        const members = make8Members();
        const data = buildSlideData("multi_person", members, "Visitor Host Team", mode);

        expect(data.roleDisplayMode).toBe(mode);
        expect(data.title).toBe("Visitor Host Team");
        const people = data.people as Array<{
          name: string;
          assignment: string;
          company: string;
          category: string;
          role: string;
          photo: string;
          photo_crop_x: number | null;
          photo_crop_y: number | null;
          photo_crop_zoom: number | null;
        }>;
        expect(people).toHaveLength(8);

        for (let i = 0; i < 8; i++) {
          const person = people[i];
          // Names remain shown by default
          expect(person.name).toBe(`Member${i + 1} Last${i + 1}`);
          // Distinct facts retained
          expect(person.company).toBe(`Company ${i + 1}`);
          expect(person.category).toBe(`Category ${i + 1}`);
          // Crop and photo preserved
          expect(person.photo).toContain(`photo_${i + 1}.jpg`);
          expect(person.photo_crop_x).toBe(i * 5);
          expect(person.photo_crop_y).toBe(i * 10);
          expect(person.photo_crop_zoom).toBeCloseTo(1 + i * 0.1);

          // SubRoleTitle null vs intentional empty vs set
          if (i === 0) {
            expect(person.assignment).toBe("Coordinator");
          } else {
            // Must NOT fall back to "Visitor Host Team"
            expect(person.assignment).toBe("");
          }

          // Legacy mode-specific role field check
          switch (mode) {
            case "ROLE_TITLE":
              expect(person.role).toBe(i === 0 ? "Coordinator" : "");
              break;
            case "COMPANY_INFO":
              expect(person.role).toBe(`Company ${i + 1}`);
              break;
            case "COMPANY_ONLY":
              expect(person.role).toBe(`Company ${i + 1}`);
              break;
            case "MEMBER_NAME":
              // Name-only: the name is already printed as the card name, so
              // the legacy role line must stay empty (never repeat the name).
              expect(person.role).toBe("");
              break;
            case "BLANK":
              expect(person.role).toBe("");
              break;
          }
        }
      });

      it("retains category fallback in COMPANY_INFO mode for multi_person when company is blank", () => {
        const members = Array.from({ length: 8 }, (_, i) =>
          makeMember({
            firstName: `Member${i + 1}`,
            lastName: `Last${i + 1}`,
            company: "",
            category: `Specialty ${i + 1}`,
            profileOverrides: {
              companyName: "",
              presentingCategory: `Specialty ${i + 1}`,
            },
          })
        );

        const data = buildSlideData("multi_person", members, "Team", "COMPANY_INFO");
        expect(data.roleDisplayMode).toBe("COMPANY_INFO");
        const people = data.people as Array<{ role: string; company: string; category: string }>;
        expect(people).toHaveLength(8);
        for (let i = 0; i < 8; i++) {
          expect(people[i].company).toBe("");
          expect(people[i].category).toBe(`Specialty ${i + 1}`);
          // Falls back to category
          expect(people[i].role).toBe(`Specialty ${i + 1}`);
        }
      });
    });
  });
});

describe("Category leaf on member slides", () => {
  const path = "Health & Wellness > Doctor/Physician > Doctor/Physician";

  function pathMember(presentingCategory: string | null = null) {
    return makeMember({
      company: "Acme Clinic",
      category: "",
      profileOverrides: {
        companyName: "Acme Clinic",
        presentingCategory,
        bniCategory: path,
      },
    });
  }

  it.each(["single_person", "side_by_side", "presenter_card"])(
    "%s prints the BNI leaf, not the full path, under COMPANY_INFO",
    (templateKey) => {
      const data = buildSlideData(templateKey, [pathMember()], "Member", "COMPANY_INFO");
      expect(data.category).toBe("Doctor/Physician");
    }
  );

  it("multi_person prints the BNI leaf per person", () => {
    const data = buildSlideData("multi_person", [pathMember(), pathMember()], "Team", "COMPANY_INFO");
    const people = data.people as Array<{ category: string }>;
    expect(people.map((p) => p.category)).toEqual(["Doctor/Physician", "Doctor/Physician"]);
  });

  it("presentingCategory still wins over the BNI leaf", () => {
    for (const key of ["single_person", "side_by_side", "presenter_card"]) {
      const data = buildSlideData(key, [pathMember("Family Doctor")], "Member", "COMPANY_INFO");
      expect(data.category).toBe("Family Doctor");
    }
    const multi = buildSlideData("multi_person", [pathMember("Family Doctor")], "Team", "COMPANY_INFO");
    expect((multi.people as Array<{ category: string }>)[0].category).toBe("Family Doctor");
  });
});

