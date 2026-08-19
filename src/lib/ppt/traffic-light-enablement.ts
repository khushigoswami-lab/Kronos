import { TRAFFIC_LIGHT_SLIDE_KEY } from "@/lib/ppt-slides";

export function isTrafficLightSlideEnabled(args: {
  slideKey: string;
  isEnabled: boolean;
  pptLayoutOption?: string | null;
}): boolean {
  if (args.slideKey === TRAFFIC_LIGHT_SLIDE_KEY && args.pptLayoutOption === "TRAFFIC_LIGHT_FORMAT") {
    return true;
  }
  return args.isEnabled;
}
