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
