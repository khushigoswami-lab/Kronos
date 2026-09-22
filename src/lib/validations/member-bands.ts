import { z } from "zod";

export const MEMBER_BANDS = [
  { id: "under-30", label: "Under 30 members", upperBound: 30 },
  { id: "31-40", label: "31–40 members", upperBound: 40 },
  { id: "41-50", label: "41–50 members", upperBound: 50 },
  { id: "51-60", label: "51–60 members", upperBound: 60 },
  { id: "61-70", label: "61–70 members", upperBound: 70 },
  { id: "71-80", label: "71–80 members", upperBound: 80 },
  { id: "81-90", label: "81–90 members", upperBound: 90 },
  { id: "91-100", label: "91–100 members", upperBound: 100 },
  { id: "101-110", label: "101–110 members", upperBound: 110 },
  { id: "111-120", label: "111–120 members", upperBound: 120 },
  { id: "121-130", label: "121–130 members", upperBound: 130 },
  { id: "131-140", label: "131–140 members", upperBound: 140 },
  { id: "141-150", label: "141–150 members", upperBound: 150 },
  { id: "151-200", label: "151–200 members", upperBound: 200 },
] as const;

export const memberBandIds = MEMBER_BANDS.map((b) => b.id) as [string, ...string[]];

export const memberBandIdSchema = z.enum(memberBandIds, {
  message: "Choose a member band",
});

export function memberBandUpperBound(memberBandId: string): number {
  const band = MEMBER_BANDS.find((b) => b.id === memberBandId);
  if (!band) {
    throw new Error(`Unknown member band: ${memberBandId}`);
  }
  return band.upperBound;
}
