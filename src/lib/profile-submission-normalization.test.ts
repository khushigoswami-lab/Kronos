import { describe, expect, it } from "vitest";
import { normalizeProfileSubmission } from "./profile-submission-normalization";

describe("normalizeProfileSubmission", () => {
  it("normalizes an anonymized Dolly-shaped submission without dropping valid fields", () => {
    const result = normalizeProfileSubmission({
      email: "member@example.test",
      gender: "female",
      joinDate: "20/04/2019",
      bloodGroup: "b positive",
      generalAsk: "An introduction to a procurement leader",
      officeArea: "Business district",
      officeCity: "Ahmedabad",
      photoCropX: "0.25",
      photoCropY: 0.75,
      bniCategory: "Professional services",
      companyName: "Example Co",
      dateOfBirth: "1988-02-01",
      hasChildren: "yes",
      hasParents: "no",
      parentsDetails: '{"name":"Example Parent"}',
      officeState: "Gujarat",
      phoneNumber: "9000000000",
      specificAsk: "A qualified introduction",
      specificGive: "A free consultation",
      maritalStatus: "Married",
      officeCountry: "India",
      photoCropZoom: "1.5",
      productPhotos: ["/uploads/chapter/member/product-v1.jpg"],
      residenceArea: "Residential district",
      residenceCity: "Ahmedabad",
      spouseDetails: '{"name":"Example Spouse"}',
      companyLogoUrl: "/uploads/chapter/member/logo-v1.jpg",
      memberPhotoUrl: "/uploads/chapter/member/photo-v1.jpg",
      officeMapsLink: "https://maps.example.test/office",
      residenceState: "Gujarat",
      childrenDetails: '[{"name":"Example Child"}]',
      displayLastName: "example",
      displayFirstName: "member",
      productsServices: "Consulting",
      residenceCountry: "India",
      residenceMapsLink: "https://maps.example.test/home",
      officeAddressLine1: "1 Example Road",
      officeAddressLine2: "Suite 2",
      presentingCategory: "Consulting",
      businessDescription: "An anonymized profile submission",
      productServiceVideo: null,
      residenceAddressLine1: "2 Example Road",
      unknownFutureField: "ignored",
    });

    expect(result.warnings).toEqual([]);
    expect(result.profile).toMatchObject({
      maritalStatus: "MARRIED",
      gender: "Female",
      bloodGroup: "B+",
      hasChildren: true,
      hasParents: false,
      parentsDetails: '{"name":"Example Parent"}',
      photoCropX: 0.25,
      photoCropY: 0.75,
      photoCropZoom: 1.5,
      productPhotos: ["/uploads/chapter/member/product-v1.jpg"],
      memberPhotoUrl: "/uploads/chapter/member/photo-v1.jpg",
    });
    expect(result.profile.joinDate).toEqual(new Date("2019-04-20T00:00:00.000Z"));
    expect(result.profile.dateOfBirth).toEqual(new Date("1988-02-01T00:00:00.000Z"));
    expect(result.member).toMatchObject({
      firstName: "member",
      lastName: "example",
      email: "member@example.test",
      company: "Example Co",
      category: "Professional services",
      phone: "9000000000",
    });
    expect(result.member.joinDate).toEqual(new Date("2019-04-20T00:00:00.000Z"));
  });

  it("skips only values that cannot be normalized and reports field warnings", () => {
    const result = normalizeProfileSubmission({
      displayFirstName: "Valid",
      joinDate: "not-a-date",
      hasChildren: "sometimes",
      photoCropZoom: "not-a-number",
      productPhotos: ["/uploads/chapter/member/valid.jpg", 7],
      ignoredClientOnlyField: { value: true },
    });

    expect(result.profile).toEqual({
      displayFirstName: "Valid",
      productPhotos: ["/uploads/chapter/member/valid.jpg"],
    });
    expect(result.member).toEqual({ firstName: "Valid" });
    expect(result.warnings).toEqual([
      { field: "joinDate", reason: "invalid date" },
      { field: "hasChildren", reason: "invalid boolean" },
      { field: "photoCropZoom", reason: "invalid number" },
      { field: "productPhotos", reason: "ignored 1 invalid media value" },
    ]);
  });

  it("skips a non-enum gender label instead of passing it through to persistence", () => {
    const result = normalizeProfileSubmission({ gender: "not-a-gender" });

    expect(result.profile).toEqual({});
    expect(result.warnings).toEqual([{ field: "gender", reason: "invalid enum value" }]);
  });
});
