import { describe, expect, it } from "vitest";
import { isTrafficLightSlideEnabled } from "../traffic-light-enablement";
import { TRAFFIC_LIGHT_SLIDE_KEY } from "@/lib/ppt-slides";

describe("isTrafficLightSlideEnabled", () => {
  it("forces the traffic-light slide on when layout is TRAFFIC_LIGHT_FORMAT", () => {
    expect(
      isTrafficLightSlideEnabled({
        slideKey: TRAFFIC_LIGHT_SLIDE_KEY,
        isEnabled: false,
        pptLayoutOption: "TRAFFIC_LIGHT_FORMAT",
      }),
    ).toBe(true);
  });

  it("leaves other slides unchanged under traffic-light layout", () => {
    expect(
      isTrafficLightSlideEnabled({
        slideKey: "slide_01_welcome",
        isEnabled: false,
        pptLayoutOption: "TRAFFIC_LIGHT_FORMAT",
      }),
    ).toBe(false);
  });

  it("respects the stored toggle for other layouts", () => {
    expect(
      isTrafficLightSlideEnabled({
        slideKey: TRAFFIC_LIGHT_SLIDE_KEY,
        isEnabled: true,
        pptLayoutOption: "CUSTOM",
      }),
    ).toBe(true);
    expect(
      isTrafficLightSlideEnabled({
        slideKey: TRAFFIC_LIGHT_SLIDE_KEY,
        isEnabled: false,
        pptLayoutOption: "CUSTOM",
      }),
    ).toBe(false);
  });
});
