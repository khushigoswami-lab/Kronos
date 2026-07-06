import { describe, test, expect } from "vitest";
import { profileSubmissionSchema } from "./profile";

const base = {
  displayFirstName: "Sasha",
  displayLastName: "Patel",
  companyName: "TechnoDoc",
  presentingCategory: "IT Consulting",
};

describe("profileSubmissionSchema — video XOR photos refine", () => {
  // The form's "Products / Services Showcase" picker enforces mutual
  // exclusion in the UI; this refine() is the wire-side guard so a bad
  // client can't slip both through. The DB has a matching CHECK
  // constraint as the third line of defence.

  test("accepts only video", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      productServiceVideo: "/uploads/v.mp4",
      productPhotos: [],
    });
    expect(r.success).toBe(true);
  });

  test("accepts only photos", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      productServiceVideo: "",
      productPhotos: ["/uploads/a.jpg", "/uploads/b.jpg"],
    });
    expect(r.success).toBe(true);
  });

  test("accepts neither set", () => {
    const r = profileSubmissionSchema.safeParse({ ...base });
    expect(r.success).toBe(true);
  });

  test("accepts neither set (empty values explicit)", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      productServiceVideo: "",
      productPhotos: [],
    });
    expect(r.success).toBe(true);
  });

  test("rejects both set", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      productServiceVideo: "/uploads/v.mp4",
      productPhotos: ["/uploads/a.jpg"],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(JSON.stringify(r.error.flatten())).toMatch(/either.*OR.*not both/i);
    }
  });

  test("treats whitespace-only video as not set", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      productServiceVideo: "   ",
      productPhotos: ["/uploads/a.jpg"],
    });
    expect(r.success).toBe(true);
  });
});

describe("profileSubmissionSchema — BNI Asks & Gives length cap", () => {
  // The 3 fields are one-line answers. zod caps at 200 chars; the UI also
  // sets maxLength={200} on the inputs so the browser blocks typing past
  // the cap before submit. zod is the wire-side guard if a bad client
  // slips through more.

  test("accepts <=200 chars on all three", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      specificAsk: "x".repeat(200),
      generalAsk: "y".repeat(200),
      specificGive: "z".repeat(200),
    });
    expect(r.success).toBe(true);
  });

  test("rejects >200 chars on specificAsk", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      specificAsk: "x".repeat(201),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(JSON.stringify(r.error.flatten())).toMatch(/Max 200 characters/);
    }
  });

  test("rejects >200 chars on generalAsk", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      generalAsk: "y".repeat(201),
    });
    expect(r.success).toBe(false);
  });

  test("rejects >200 chars on specificGive", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      specificGive: "z".repeat(201),
    });
    expect(r.success).toBe(false);
  });

  test("accepts undefined (all three optional)", () => {
    const r = profileSubmissionSchema.safeParse({ ...base });
    expect(r.success).toBe(true);
  });

  test("accepts empty string", () => {
    const r = profileSubmissionSchema.safeParse({
      ...base,
      specificAsk: "",
      generalAsk: "",
      specificGive: "",
    });
    expect(r.success).toBe(true);
  });
});

describe("profileSubmissionSchema — bloodGroup enum", () => {
  test.each(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])(
    "accepts %s",
    (value) => {
      const r = profileSubmissionSchema.safeParse({ ...base, bloodGroup: value });
      expect(r.success).toBe(true);
    },
  );

  test("accepts undefined (optional field)", () => {
    const r = profileSubmissionSchema.safeParse({ ...base });
    expect(r.success).toBe(true);
  });

  test("rejects a value outside the 8 standard groups", () => {
    const r = profileSubmissionSchema.safeParse({ ...base, bloodGroup: "Z+" });
    expect(r.success).toBe(false);
  });

  test("rejects lowercase / free-text variants", () => {
    const r = profileSubmissionSchema.safeParse({ ...base, bloodGroup: "o positive" });
    expect(r.success).toBe(false);
  });
});
