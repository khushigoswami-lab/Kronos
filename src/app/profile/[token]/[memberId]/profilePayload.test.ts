import { describe, expect, it } from "vitest";
import {
  buildProfileSubmissionPayload,
  parseProfileResponseIntoFormData,
  type ProfileFormData,
  type ProfileGetResponse,
} from "./profilePayload";
import { profileSubmissionSchema } from "@/lib/validations/profile";

// Fully-filled frontend FormData mirroring the shape ProfileForm.tsx maintains
// today (with the wrong-named keys: phone, photoUrl, videoUrl, nested
// office/residence addresses, MARRIED toggle, children/parents/spouse, etc.).
const FULL_FORM: ProfileFormData = {
  displayFirstName: "Sasha",
  displayLastName: "Goyal",
  companyName: "TechnoDoc Solutions",
  phone: "+91 98765 43210",
  email: "",
  bniCategory: "Computer & Programming > IT Consultants",
  presentingCategory: "Web Development, Ayurveda",
  joinDate: "2024-06-15",
  productsServices: "Custom web apps; Ayurveda consulting",
  businessDescription: "Bespoke software for boutique clinics.",
  specificAsk: "Intro to a CFO at a Series-B SaaS company in Ahmedabad",
  generalAsk: "More referrals from healthcare professionals",
  specificGive: "Free 30-min ops review for any chapter member this week",
  officeAddress: {
    line1: "Flat 4B, Trinity Towers",
    line2: "Near City Mall, MG Road",
    area: "Navrangpura",
    city: "Ahmedabad",
    state: "Gujarat",
    country: "India",
    lat: 23.0225,
    lng: 72.5714,
  },
  photoUrl: "https://cdn.example.com/photo.jpg",
  companyLogoUrl: "https://cdn.example.com/logo.png",
  // Showcase mode = photos. Setting videoUrl alongside non-empty
  // productPhotos would now violate the XOR rule (Sasha 2026-05-01).
  videoUrl: "",
  productPhotos: [
    "https://cdn.example.com/p1.jpg",
    "https://cdn.example.com/p2.jpg",
  ],
  dateOfBirth: "1990-03-21",
  bloodGroup: "B+",
  maritalStatus: "MARRIED",
  spouse: { name: "Aisha", dob: "1992-07-04", anniversary: "2018-12-12" },
  children: [
    { name: "Arjun", dob: "2020-05-01" },
    { name: "Meera", dob: "2022-09-10" },
  ],
  parents: {
    motherName: "Priya",
    motherDob: "1962-01-09",
    fatherName: "Ravi",
    fatherDob: "1958-11-30",
  },
  residenceAddress: {
    line1: "Bungalow 12, Vastrapur",
    line2: "Lake View Road",
    area: "Vastrapur",
    city: "Ahmedabad",
    state: "Gujarat",
    country: "India",
    lat: 23.04,
    lng: 72.52,
  },
  photoCropX: 0.42,
  photoCropY: 0.38,
  photoCropZoom: 1.5,
};

describe("buildProfileSubmissionPayload", () => {
  it("renames keys, flattens addresses, JSON-stringifies family details", () => {
    const out = buildProfileSubmissionPayload(FULL_FORM, true, true);

    // Renames
    expect(out.phoneNumber).toBe("+91 98765 43210");
    expect(out.memberPhotoUrl).toBe("https://cdn.example.com/photo.jpg");
    // FULL_FORM uses photos showcase, so video URL maps to undefined.
    expect(out.productServiceVideo).toBeUndefined();

    // Flatten office address (lat/lng dropped — schema doesn't take them)
    expect(out.officeAddressLine1).toBe("Flat 4B, Trinity Towers");
    expect(out.officeAddressLine2).toBe("Near City Mall, MG Road");
    expect(out.officeArea).toBe("Navrangpura");
    expect(out.officeCity).toBe("Ahmedabad");
    expect(out.officeState).toBe("Gujarat");
    expect(out.officeCountry).toBe("India");

    // Flatten residence address
    expect(out.residenceAddressLine1).toBe("Bungalow 12, Vastrapur");
    expect(out.residenceAddressLine2).toBe("Lake View Road");
    expect(out.residenceArea).toBe("Vastrapur");
    expect(out.residenceCity).toBe("Ahmedabad");
    expect(out.residenceState).toBe("Gujarat");
    expect(out.residenceCountry).toBe("India");

    // Title-case marital status
    expect(out.maritalStatus).toBe("Married");

    // Family details serialized as JSON
    expect(out.hasChildren).toBe(true);
    expect(out.childrenDetails).toBe(JSON.stringify(FULL_FORM.children));
    expect(out.hasParents).toBe(true);
    expect(out.parentsDetails).toBe(JSON.stringify(FULL_FORM.parents));
    expect(out.spouseDetails).toBe(JSON.stringify(FULL_FORM.spouse));

    // Empty email becomes undefined (zod email() rejects "")
    expect(out.email).toBeUndefined();

    // Other identity / business fields preserved
    expect(out.displayFirstName).toBe("Sasha");
    expect(out.displayLastName).toBe("Goyal");
    expect(out.companyName).toBe("TechnoDoc Solutions");
    expect(out.bniCategory).toBe("Computer & Programming > IT Consultants");
    expect(out.presentingCategory).toBe("Web Development, Ayurveda");
    expect(out.productsServices).toBe("Custom web apps; Ayurveda consulting");
    expect(out.businessDescription).toBe("Bespoke software for boutique clinics.");
    expect(out.specificAsk).toBe(FULL_FORM.specificAsk);
    expect(out.generalAsk).toBe(FULL_FORM.generalAsk);
    expect(out.specificGive).toBe(FULL_FORM.specificGive);
    expect(out.dateOfBirth).toBe("1990-03-21");
    expect(out.bloodGroup).toBe("B+");
    expect(out.joinDate).toBe("2024-06-15");
    expect(out.productPhotos).toEqual([
      "https://cdn.example.com/p1.jpg",
      "https://cdn.example.com/p2.jpg",
    ]);
  });

  it("output passes profileSubmissionSchema validation", () => {
    const out = buildProfileSubmissionPayload(FULL_FORM, true, true);
    const result = profileSubmissionSchema.safeParse(out);
    if (!result.success) {
      // Surface the actual zod errors so a regression is debuggable.
      throw new Error(
        "schema validation failed: " + JSON.stringify(result.error.flatten(), null, 2)
      );
    }
    expect(result.success).toBe(true);
  });

  it("omits children/parents details when toggles are off", () => {
    const out = buildProfileSubmissionPayload(FULL_FORM, false, false);
    expect(out.hasChildren).toBe(false);
    expect(out.hasParents).toBe(false);
    expect(out.childrenDetails).toBeUndefined();
    expect(out.parentsDetails).toBeUndefined();
    // Spouse stays only because maritalStatus is MARRIED.
    expect(out.spouseDetails).toBe(JSON.stringify(FULL_FORM.spouse));
  });

  it("forwards photo crop coords (X / Y / Zoom) when set", () => {
    const out = buildProfileSubmissionPayload(FULL_FORM, true, true);
    expect(out.photoCropX).toBe(0.42);
    expect(out.photoCropY).toBe(0.38);
    expect(out.photoCropZoom).toBe(1.5);
  });

  it("omits photo crop coords when null (legacy / fresh upload)", () => {
    const out = buildProfileSubmissionPayload(
      { ...FULL_FORM, photoCropX: null, photoCropY: null, photoCropZoom: null },
      true,
      true,
    );
    expect(out.photoCropX).toBeUndefined();
    expect(out.photoCropY).toBeUndefined();
    expect(out.photoCropZoom).toBeUndefined();
  });

  it("omits bloodGroup when unset", () => {
    const out = buildProfileSubmissionPayload({ ...FULL_FORM, bloodGroup: "" }, true, true);
    expect(out.bloodGroup).toBeUndefined();
  });

  it("omits spouseDetails when not married", () => {
    const out = buildProfileSubmissionPayload(
      { ...FULL_FORM, maritalStatus: "UNMARRIED" },
      true,
      true
    );
    expect(out.maritalStatus).toBe("Unmarried");
    expect(out.spouseDetails).toBeUndefined();
  });
});

describe("parseProfileResponseIntoFormData", () => {
  it("rebuilds nested addresses and parses family JSON strings", () => {
    const serverData: ProfileGetResponse = {
      displayFirstName: "Sasha",
      displayLastName: "Goyal",
      companyName: "TechnoDoc Solutions",
      phoneNumber: "+91 98765 43210",
      email: "sasha@example.com",
      bniCategory: "Computer & Programming > IT Consultants",
      presentingCategory: "Web Development, Ayurveda",
      joinDate: "2024-06-15",
      productsServices: "Custom web apps",
      businessDescription: "Bespoke software.",
      officeAddressLine1: "Flat 4B, Trinity Towers",
      officeAddressLine2: "Near City Mall",
      officeArea: "Navrangpura",
      officeCity: "Ahmedabad",
      officeState: "Gujarat",
      officeCountry: "India",
      memberPhotoUrl: "https://cdn.example.com/photo.jpg",
      companyLogoUrl: "https://cdn.example.com/logo.png",
      productServiceVideo: "https://cdn.example.com/video.mp4",
      productPhotos: ["https://cdn.example.com/p1.jpg"],
      dateOfBirth: "1990-03-21",
      bloodGroup: "AB-",
      maritalStatus: "Married",
      hasChildren: true,
      childrenDetails: JSON.stringify([{ name: "Arjun", dob: "2020-05-01" }]),
      hasParents: true,
      parentsDetails: JSON.stringify({ motherName: "Priya", fatherName: "Ravi" }),
      spouseDetails: JSON.stringify({ name: "Aisha", dob: "1992-07-04" }),
      residenceAddressLine1: "Bungalow 12",
      residenceAddressLine2: "Lake View Road",
      residenceArea: "Vastrapur",
      residenceCity: "Ahmedabad",
      residenceState: "Gujarat",
      residenceCountry: "India",
    };

    const form = parseProfileResponseIntoFormData(serverData);
    expect(form.phone).toBe("+91 98765 43210");
    expect(form.photoUrl).toBe("https://cdn.example.com/photo.jpg");
    expect(form.videoUrl).toBe("https://cdn.example.com/video.mp4");
    expect(form.bloodGroup).toBe("AB-");
    expect(form.maritalStatus).toBe("MARRIED");
    expect(form.officeAddress).toMatchObject({
      line1: "Flat 4B, Trinity Towers",
      city: "Ahmedabad",
      state: "Gujarat",
    });
    expect(form.residenceAddress).toMatchObject({
      line1: "Bungalow 12",
      area: "Vastrapur",
    });
    expect(form.children).toEqual([{ name: "Arjun", dob: "2020-05-01" }]);
    expect(form.parents).toEqual({ motherName: "Priya", fatherName: "Ravi" });
    expect(form.spouse).toEqual({ name: "Aisha", dob: "1992-07-04" });
  });

  it("round-trips: parse → build → schema-valid; fields survive both directions", () => {
    // Server-shaped data (flat columns, JSON-string family fields).
    const serverData: ProfileGetResponse = {
      displayFirstName: "Sasha",
      displayLastName: "Goyal",
      companyName: "TechnoDoc Solutions",
      phoneNumber: "+91 98765 43210",
      email: "sasha@example.com",
      bniCategory: "Computer & Programming > IT Consultants",
      presentingCategory: "Web Development, Ayurveda",
      joinDate: "2024-06-15",
      productsServices: "Custom web apps; Ayurveda consulting",
      businessDescription: "Bespoke software for boutique clinics.",
      specificAsk: "Intro to a CFO at a Series-B SaaS company in Ahmedabad",
      generalAsk: "More referrals from healthcare professionals",
      specificGive: "Free 30-min ops review for any chapter member this week",
      officeAddressLine1: "Flat 4B, Trinity Towers",
      officeAddressLine2: "Near City Mall, MG Road",
      officeArea: "Navrangpura",
      officeCity: "Ahmedabad",
      officeState: "Gujarat",
      officeCountry: "India",
      memberPhotoUrl: "https://cdn.example.com/photo.jpg",
      companyLogoUrl: "https://cdn.example.com/logo.png",
      // Round-trip uses VIDEO showcase. Photos and video are mutually
      // exclusive (XOR) — refine() rejects both being set.
      productServiceVideo: "https://cdn.example.com/video.mp4",
      productPhotos: [],
      dateOfBirth: "1990-03-21",
      bloodGroup: "O+",
      maritalStatus: "Married",
      hasChildren: true,
      childrenDetails: JSON.stringify([
        { name: "Arjun", dob: "2020-05-01" },
        { name: "Meera", dob: "2022-09-10" },
      ]),
      hasParents: true,
      parentsDetails: JSON.stringify({
        motherName: "Priya",
        motherDob: "1962-01-09",
        fatherName: "Ravi",
        fatherDob: "1958-11-30",
      }),
      spouseDetails: JSON.stringify({
        name: "Aisha",
        dob: "1992-07-04",
        anniversary: "2018-12-12",
      }),
      residenceAddressLine1: "Bungalow 12, Vastrapur",
      residenceAddressLine2: "Lake View Road",
      residenceArea: "Vastrapur",
      residenceCity: "Ahmedabad",
      residenceState: "Gujarat",
      residenceCountry: "India",
      photoCropX: 0.31,
      photoCropY: 0.62,
      photoCropZoom: 2.25,
    };

    const form = parseProfileResponseIntoFormData(serverData);
    const payload = buildProfileSubmissionPayload(form, true, true);

    // Schema accepts the round-tripped payload.
    const result = profileSubmissionSchema.safeParse(payload);
    expect(result.success).toBe(true);

    // The flat fields survived round-trip unchanged.
    expect(payload.phoneNumber).toBe(serverData.phoneNumber);
    expect(payload.memberPhotoUrl).toBe(serverData.memberPhotoUrl);
    expect(payload.productServiceVideo).toBe(serverData.productServiceVideo);
    expect(payload.officeAddressLine1).toBe(serverData.officeAddressLine1);
    expect(payload.officeCity).toBe(serverData.officeCity);
    expect(payload.residenceAddressLine1).toBe(serverData.residenceAddressLine1);
    expect(payload.residenceState).toBe(serverData.residenceState);
    expect(payload.maritalStatus).toBe("Married");
    expect(form.bloodGroup).toBe("O+");
    expect(payload.bloodGroup).toBe("O+");
    expect(payload.childrenDetails).toBe(serverData.childrenDetails);
    expect(payload.parentsDetails).toBe(serverData.parentsDetails);
    expect(payload.spouseDetails).toBe(serverData.spouseDetails);

    // Photo crop coords also round-trip.
    expect(form.photoCropX).toBe(0.31);
    expect(form.photoCropY).toBe(0.62);
    expect(form.photoCropZoom).toBe(2.25);
    expect(payload.photoCropX).toBe(0.31);
    expect(payload.photoCropY).toBe(0.62);
    expect(payload.photoCropZoom).toBe(2.25);

    // BNI Asks & Gives — round-trip server → form → payload preserves the
    // three one-line strings unchanged.
    expect(form.specificAsk).toBe(serverData.specificAsk);
    expect(form.generalAsk).toBe(serverData.generalAsk);
    expect(form.specificGive).toBe(serverData.specificGive);
    expect(payload.specificAsk).toBe(serverData.specificAsk);
    expect(payload.generalAsk).toBe(serverData.generalAsk);
    expect(payload.specificGive).toBe(serverData.specificGive);
  });
});

describe("profilePayload — BNI Asks & Gives empty handling", () => {
  it("treats empty strings as 'not provided' (omits from payload)", () => {
    const out = buildProfileSubmissionPayload(
      { ...FULL_FORM, specificAsk: "", generalAsk: "", specificGive: "" },
      true,
      true,
    );
    expect(out.specificAsk).toBeUndefined();
    expect(out.generalAsk).toBeUndefined();
    expect(out.specificGive).toBeUndefined();
  });

  it("server null fields parse to empty strings on the form", () => {
    const serverData: ProfileGetResponse = {
      specificAsk: null,
      generalAsk: null,
      specificGive: null,
    };
    const form = parseProfileResponseIntoFormData(serverData);
    expect(form.specificAsk).toBe("");
    expect(form.generalAsk).toBe("");
    expect(form.specificGive).toBe("");
  });
});
