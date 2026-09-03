import { describe, it, expect, vi } from "vitest";

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: {
      data: [
        {
          id: "slide_51_welcome_visitors",
          label: "Welcome Visitors",
          section: "Post-Weekly",
          template: "visitor_welcome",
          fields: [
            { key: "title", label: "Title", type: "text" },
            { key: "visitors", label: "Visitors", type: "visitor_list" },
          ],
        },
      ],
    },
    isLoading: false,
    error: null,
  }),
}));

import { useSchemaForSlide } from "../useSlideSchemas";

describe("useSchemaForSlide", () => {
  it("resolves exact slide key", () => {
    const { schema } = useSchemaForSlide("slide_51_welcome_visitors");
    expect(schema).not.toBeNull();
    expect(schema?.id).toBe("slide_51_welcome_visitors");
    expect(schema?.template).toBe("visitor_welcome");
  });

  it("resolves cloned slide key by stripping __clone_ timestamp suffix", () => {
    const { schema } = useSchemaForSlide("slide_51_welcome_visitors__clone_1725350000000");
    expect(schema).not.toBeNull();
    expect(schema?.id).toBe("slide_51_welcome_visitors");
    expect(schema?.template).toBe("visitor_welcome");
    expect(schema?.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "visitors", type: "visitor_list" }),
      ])
    );
  });
});
