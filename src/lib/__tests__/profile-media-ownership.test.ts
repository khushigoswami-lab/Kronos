import { describe, expect, it } from "vitest";
import {
  draftMedia,
  foreignMediaFields,
  isForeignMediaValue,
  scrubDraftMedia,
  submissionMedia,
} from "../profile-media-ownership";

const CHAPTER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_CHAPTER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER = "11111111-1111-4111-8111-111111111111";
const OTHER_MEMBER = "22222222-2222-4222-8222-222222222222";
const owner = { chapterId: CHAPTER, memberId: MEMBER };
const own = (rest: string) => `/uploads/${CHAPTER}/${MEMBER}/${rest}`;

describe("isForeignMediaValue", () => {
  it("accepts the owner's canonical per-member paths", () => {
    expect(isForeignMediaValue(own("photo-v1.jpg"), owner)).toBe(false);
    expect(isForeignMediaValue(own("video-v2.mp4"), owner)).toBe(false);
    expect(isForeignMediaValue(own("products/0-v1.png"), owner)).toBe(false);
  });

  it("rejects another chapter's media for the same member id", () => {
    expect(isForeignMediaValue(`/uploads/${OTHER_CHAPTER}/${MEMBER}/photo-v1.jpg`, owner)).toBe(true);
  });

  it("rejects the production bug: another chapter and another member", () => {
    expect(isForeignMediaValue(`/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/video-v1.mp4`, owner)).toBe(true);
  });

  it("rejects another member of the same chapter", () => {
    expect(isForeignMediaValue(`/uploads/${CHAPTER}/${OTHER_MEMBER}/photo-v1.jpg`, owner)).toBe(true);
  });

  it("rejects nested sub-paths other than products/", () => {
    expect(isForeignMediaValue(own("a/b.jpg"), owner)).toBe(true);
    expect(isForeignMediaValue(own("products/a/b.jpg"), owner)).toBe(true);
    expect(isForeignMediaValue(own("products/"), owner)).toBe(true);
  });

  it("compares ids exactly, not case-insensitively", () => {
    expect(isForeignMediaValue(`/uploads/${CHAPTER.toUpperCase()}/${MEMBER}/photo-v1.jpg`, owner)).toBe(true);
  });

  it("rejects a chapter-shaped first segment that is not a full canonical path", () => {
    expect(isForeignMediaValue(`/uploads/${OTHER_CHAPTER}/not-a-member/photo-v1.jpg`, owner)).toBe(true);
    expect(isForeignMediaValue(`/uploads/${OTHER_CHAPTER}/photo-v1.jpg`, owner)).toBe(true);
  });

  it.each([
    ["dot-dot traversal", own("../x.jpg")],
    ["dot-dot to another member", `/uploads/${CHAPTER}/${MEMBER}/../${OTHER_MEMBER}/photo-v1.jpg`],
    ["percent-encoded dot", own("%2e%2e/x.jpg")],
    ["percent sign", own("photo%20v1.jpg")],
    ["backslash", `/uploads/${CHAPTER}\\${MEMBER}\\photo-v1.jpg`],
    ["query string", own("photo-v1.jpg?x=1")],
    ["fragment", own("photo-v1.jpg#x")],
    ["double slash", `/uploads//${OTHER_CHAPTER}/${OTHER_MEMBER}/photo-v1.jpg`],
    ["double slash inside", `/uploads/${CHAPTER}/${MEMBER}//photo-v1.jpg`],
    ["dot-dot in a flat legacy path", "/uploads/members/../x.jpg"],
  ])("rejects %s", (_name, value) => {
    expect(isForeignMediaValue(value, owner)).toBe(true);
  });

  it("rejects a foreign path hidden behind surrounding whitespace", () => {
    expect(isForeignMediaValue(` /uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/video-v1.mp4 `, owner)).toBe(true);
  });

  it("accepts the owner's imported photo and rejects anyone else's", () => {
    expect(isForeignMediaValue(`/uploads/imported-photos/batch1/${MEMBER}-0123456789abcdef.jpg`, owner)).toBe(false);
    expect(isForeignMediaValue(`/uploads/imported-photos/batch_1-a/${MEMBER}-0123456789abcdef.WEBP`, owner)).toBe(false);
    expect(isForeignMediaValue(`/uploads/imported-photos/batch1/${OTHER_MEMBER}-0123456789abcdef.jpg`, owner)).toBe(true);
  });

  it.each([
    "/uploads/imported-photos/x.jpg",
    "/uploads/imported-photos/batch1/x.jpg",
    `/uploads/imported-photos/batch1/${MEMBER}.jpg`,
    `/uploads/imported-photos/batch1/${MEMBER}-0123.jpg`,
    `/uploads/imported-photos/batch1/${MEMBER}-0123456789abcdef.gif`,
    `/uploads/imported-photos/batch1/sub/${MEMBER}-0123456789abcdef.jpg`,
    `/uploads/imported-photos/${"a".repeat(81)}/${MEMBER}-0123456789abcdef.jpg`,
  ])("rejects a malformed imported-photos shape %s", value => {
    expect(isForeignMediaValue(value, owner)).toBe(true);
  });

  it.each([
    "/uploads/members/x.jpg",
    "/uploads/products/x.jpg",
    "/uploads/profile/x.jpg",
    "/uploads/slide-content/x.mp4",
    "/uploads/members/sub/x.jpg",
    "/uploads/a.jpg",
    "https://example.com/photo.jpg?size=large",
    "photo.jpg",
  ])("keeps accepting flat legacy and external values: %s", value => {
    expect(isForeignMediaValue(value, owner)).toBe(false);
  });

  describe("absolute URLs", () => {
    const host = "https://bni.letsdoitsmartly.com";

    it("judges an absolute URL on our upload storage by its pathname", () => {
      expect(isForeignMediaValue(`${host}/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/video-v1.mp4`, owner)).toBe(true);
      expect(isForeignMediaValue(`http://localhost:3000/uploads/${CHAPTER}/${OTHER_MEMBER}/photo-v1.jpg`, owner)).toBe(true);
      expect(isForeignMediaValue(`${host}/uploads/${CHAPTER}/${MEMBER}/photo-v1.jpg`, owner)).toBe(false);
      expect(isForeignMediaValue(`${host}/uploads/members/x.jpg`, owner)).toBe(false);
    });

    it("judges protocol-relative URLs the same way", () => {
      expect(isForeignMediaValue(`//bni.letsdoitsmartly.com/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/x.jpg`, owner)).toBe(true);
      expect(isForeignMediaValue(`//cdn.example.com/photo.jpg`, owner)).toBe(false);
    });

    it("resolves dot segments before judging and rejects repeated slashes before /uploads", () => {
      expect(isForeignMediaValue(`${host}/uploads/${CHAPTER}/${MEMBER}/%2e%2e/${OTHER_MEMBER}/x.jpg`, owner)).toBe(true);
      expect(isForeignMediaValue(`${host}//uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/x.jpg`, owner)).toBe(true);
    });

    it("keeps external URLs that are not on upload storage", () => {
      expect(isForeignMediaValue("https://example.com/photo.jpg", owner)).toBe(false);
      expect(isForeignMediaValue("https://example.com/a//b?x=%20#frag", owner)).toBe(false);
      expect(isForeignMediaValue("https://example.com/not-uploads/x.jpg", owner)).toBe(false);
    });

    it.each(["http://", "https://[bad", "https:///"])("treats an unparseable absolute URL as foreign: %s", value => {
      expect(isForeignMediaValue(value, owner)).toBe(true);
    });
  });

  describe("relative values a browser would normalize", () => {
    it.each([
      ["a dot segment before the other member's ids", `/uploads/./${OTHER_CHAPTER}/${OTHER_MEMBER}/photo-v1.jpg`],
      ["a tab inside the root", `/upl\toads/${OTHER_CHAPTER}/${OTHER_MEMBER}/x.jpg`],
      ["a newline between the ids", `/uploads/${OTHER_CHAPTER}\n/${OTHER_MEMBER}/x.jpg`],
      ["a carriage return inside the path", `/uploads/${OTHER_CHAPTER}/\r${OTHER_MEMBER}/x.jpg`],
      ["a NUL byte", `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/x\u0000.jpg`],
      ["a DEL character", `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/x\u007f.jpg`],
      ["a dot segment even under the owner's own ids", `/uploads/./${CHAPTER}/${MEMBER}/x.jpg`],
      ["a dot segment inside the owner's own folder", own("./x.jpg")],
      ["a trailing dot segment", "/uploads/members/."],
      ["a control character in an otherwise flat legacy path", "/uploads/members/x\u0001.jpg"],
      ["a control character in an absolute URL", `https://bni.letsdoitsmartly.com/uploads/${CHAPTER}/${MEMBER}/x\n.jpg`],
    ])("rejects %s", (_name, value) => {
      expect(isForeignMediaValue(value, owner)).toBe(true);
    });

    it("still accepts the owner's canonical, flat legacy and imported values", () => {
      expect(isForeignMediaValue(own("photo-v1.jpg"), owner)).toBe(false);
      expect(isForeignMediaValue(own("products/0-v1.png"), owner)).toBe(false);
      expect(isForeignMediaValue("/uploads/members/x.jpg", owner)).toBe(false);
      expect(isForeignMediaValue(`/uploads/imported-photos/batch1/${MEMBER}-0123456789abcdef.jpg`, owner)).toBe(false);
    });

    it("does not reject flat legacy files only because a browser would percent-encode their name", () => {
      expect(isForeignMediaValue("/uploads/members/my photo.jpg", owner)).toBe(false);
      expect(isForeignMediaValue("/uploads/members/caf\u00e9.jpg", owner)).toBe(false);
    });

    it("keeps dots inside file names", () => {
      expect(isForeignMediaValue("/uploads/members/photo.v1.jpg", owner)).toBe(false);
      expect(isForeignMediaValue(own("photo.v1.jpg"), owner)).toBe(false);
      expect(isForeignMediaValue("/uploads/members/.hidden.jpg", owner)).toBe(false);
    });
  });

  it("never mistakes a legacy root for an id", () => {
    for (const root of ["members", "products", "profile", "slide-content", "imported-photos", "layouts", "rnt-swap"]) {
      expect(isForeignMediaValue(`/uploads/${root}/${MEMBER}/photo-v1.jpg`, owner)).toBe(root === "imported-photos");
    }
  });

  it.each([undefined, null, "", 42, {}, [], true])("treats %p as not foreign", value => {
    expect(isForeignMediaValue(value, owner)).toBe(false);
  });
});

describe("foreignMediaFields", () => {
  const foreign = `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/video-v1.mp4`;

  it("returns nothing for an empty or clean payload", () => {
    expect(foreignMediaFields({}, owner)).toEqual([]);
    expect(
      foreignMediaFields(
        {
          memberPhotoUrl: own("photo-v1.jpg"),
          companyLogoUrl: null,
          productServiceVideo: "",
          productPhotos: [own("products/0-v1.jpg"), "/uploads/products/legacy.jpg"],
        },
        owner,
      ),
    ).toEqual([]);
  });

  it("names every foreign field", () => {
    expect(
      foreignMediaFields(
        {
          memberPhotoUrl: `/uploads/${OTHER_CHAPTER}/${MEMBER}/photo-v1.jpg`,
          companyLogoUrl: `/uploads/${CHAPTER}/${OTHER_MEMBER}/logo-v1.png`,
          productServiceVideo: foreign,
          productPhotos: [own("products/0-v1.jpg")],
        },
        owner,
      ),
    ).toEqual(["memberPhotoUrl", "companyLogoUrl", "productServiceVideo"]);
  });

  it("flags productPhotos when one entry is foreign", () => {
    expect(
      foreignMediaFields({ productPhotos: [own("products/0-v1.jpg"), `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/products/1-v1.jpg`] }, owner),
    ).toEqual(["productPhotos"]);
  });

  it("ignores productPhotos that is not an array", () => {
    expect(foreignMediaFields({ productPhotos: foreign }, owner)).toEqual([]);
  });
});

describe("submissionMedia", () => {
  it("picks only the four media keys", () => {
    expect(
      submissionMedia({ memberPhotoUrl: "a", companyLogoUrl: "b", productServiceVideo: "c", productPhotos: ["d"], bio: "x" }),
    ).toEqual({ memberPhotoUrl: "a", companyLogoUrl: "b", productServiceVideo: "c", productPhotos: ["d"] });
  });

  it("returns an empty object for non-object payloads", () => {
    expect(submissionMedia(null)).toEqual({});
    expect(submissionMedia("x")).toEqual({});
    expect(submissionMedia([1])).toEqual({});
    expect(submissionMedia({ bio: "x" })).toEqual({});
  });
});

describe("draftMedia", () => {
  it("maps the draft form keys onto the submission media keys", () => {
    expect(
      draftMedia({
        form: { photoUrl: "p", companyLogoUrl: "l", videoUrl: "v", productPhotos: ["a"], bio: "x" },
        hasChildren: false,
      }),
    ).toEqual({ memberPhotoUrl: "p", companyLogoUrl: "l", productServiceVideo: "v", productPhotos: ["a"] });
  });

  it("returns an empty object when there is no form object", () => {
    expect(draftMedia(null)).toEqual({});
    expect(draftMedia({ bio: "x" })).toEqual({});
    expect(draftMedia({ form: "nope" })).toEqual({});
    expect(draftMedia({ form: [] })).toEqual({});
  });
});

describe("scrubDraftMedia", () => {
  const foreignPhoto = `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/photo-v1.jpg`;
  const foreignLogo = `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/logo-v1.png`;
  const foreignVideo = `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/video-v1.mp4`;
  const foreignProduct = `/uploads/${OTHER_CHAPTER}/${OTHER_MEMBER}/products/0-v1.jpg`;
  const draft = (form: Record<string, unknown>) => ({ form: { bio: "kept", ...form } as Record<string, unknown>, hasChildren: true });

  it("returns the same reference when nothing is foreign", () => {
    const clean = draft({ photoUrl: own("photo-v1.jpg"), videoUrl: "", productPhotos: [own("products/0-v1.jpg")] });
    expect(scrubDraftMedia(clean, owner, null)).toBe(clean);
  });

  it("passes through payloads without a form object", () => {
    const noForm = { bio: "x" };
    expect(scrubDraftMedia(noForm, owner, null)).toBe(noForm);
    expect(scrubDraftMedia(null, owner, null)).toBeNull();
    expect(scrubDraftMedia("x", owner, null)).toBe("x");
    const badForm = { form: "nope" };
    expect(scrubDraftMedia(badForm, owner, null)).toBe(badForm);
  });

  it("resets a foreign photo and its crop to the fallback values", () => {
    const input = draft({ photoUrl: foreignPhoto, photoCropX: 10, photoCropY: 20, photoCropZoom: 2 });
    const out = scrubDraftMedia(input, owner, {
      photoUrl: own("photo-v3.jpg"),
      photoCropX: 1,
      photoCropY: 2,
      photoCropZoom: 1.5,
    }) as { form: Record<string, unknown>; hasChildren: boolean };
    expect(out).not.toBe(input);
    expect(out.form).toMatchObject({ photoUrl: own("photo-v3.jpg"), photoCropX: 1, photoCropY: 2, photoCropZoom: 1.5, bio: "kept" });
    expect(out.hasChildren).toBe(true);
    // The input was not mutated.
    expect(input.form.photoUrl).toBe(foreignPhoto);
    expect(input.form.photoCropX).toBe(10);
  });

  it("resets a foreign photo to empty and removes the crop when there is no fallback", () => {
    const input = draft({ photoUrl: foreignPhoto, photoCropX: 10, photoCropY: 20, photoCropZoom: 2 });
    const out = scrubDraftMedia(input, owner, null) as { form: Record<string, unknown> };
    expect(out.form.photoUrl).toBe("");
    expect(out.form).not.toHaveProperty("photoCropX");
    expect(out.form).not.toHaveProperty("photoCropY");
    expect(out.form).not.toHaveProperty("photoCropZoom");
  });

  it("removes crop keys the fallback does not have", () => {
    const input = draft({ photoUrl: foreignPhoto, photoCropX: 10, photoCropY: 20, photoCropZoom: 2 });
    const out = scrubDraftMedia(input, owner, { photoUrl: own("photo-v3.jpg"), photoCropX: 5, photoCropY: null }) as {
      form: Record<string, unknown>;
    };
    expect(out.form.photoCropX).toBe(5);
    expect(out.form).not.toHaveProperty("photoCropY");
    expect(out.form).not.toHaveProperty("photoCropZoom");
  });

  it("leaves the crop alone when the photo is the owner's own", () => {
    const input = draft({ photoUrl: own("photo-v1.jpg"), photoCropX: 10, companyLogoUrl: foreignLogo });
    const out = scrubDraftMedia(input, owner, null) as { form: Record<string, unknown> };
    expect(out.form.photoCropX).toBe(10);
    expect(out.form.photoUrl).toBe(own("photo-v1.jpg"));
    expect(out.form.companyLogoUrl).toBe("");
  });

  it("resets a foreign logo to the fallback logo", () => {
    const out = scrubDraftMedia(draft({ companyLogoUrl: foreignLogo }), owner, { companyLogoUrl: own("logo-v2.png") }) as {
      form: Record<string, unknown>;
    };
    expect(out.form.companyLogoUrl).toBe(own("logo-v2.png"));
  });

  it("drops only the foreign product photos", () => {
    const out = scrubDraftMedia(
      draft({ productPhotos: [own("products/0-v1.jpg"), foreignProduct, "/uploads/products/legacy.jpg"] }),
      owner,
      null,
    ) as { form: Record<string, unknown> };
    expect(out.form.productPhotos).toEqual([own("products/0-v1.jpg"), "/uploads/products/legacy.jpg"]);
  });

  it("clears the video when it is foreign and there is no fallback", () => {
    const out = scrubDraftMedia(draft({ videoUrl: foreignVideo }), owner, null) as { form: Record<string, unknown> };
    expect(out.form.videoUrl).toBe("");
  });

  it("keeps video/photos exclusive: fallback video wins over remaining product photos", () => {
    const out = scrubDraftMedia(draft({ videoUrl: foreignVideo, productPhotos: [own("products/0-v1.jpg")] }), owner, {
      videoUrl: own("video-v1.mp4"),
    }) as { form: Record<string, unknown> };
    expect(out.form.videoUrl).toBe(own("video-v1.mp4"));
    expect(out.form.productPhotos).toEqual([]);
  });

  it("keeps video/photos exclusive: without a fallback video the video is cleared", () => {
    const out = scrubDraftMedia(draft({ videoUrl: own("video-v1.mp4"), productPhotos: [own("products/0-v1.jpg"), foreignProduct] }), owner, {
      videoUrl: null,
    }) as { form: Record<string, unknown> };
    expect(out.form.productPhotos).toEqual([own("products/0-v1.jpg")]);
    expect(out.form.videoUrl).toBe("");
  });

  it("does not touch the video/photos choice when the scrub leaves only one of them", () => {
    const out = scrubDraftMedia(draft({ videoUrl: foreignVideo, productPhotos: [] }), owner, { videoUrl: own("video-v1.mp4") }) as {
      form: Record<string, unknown>;
    };
    expect(out.form.videoUrl).toBe(own("video-v1.mp4"));
    expect(out.form.productPhotos).toEqual([]);
  });
});
