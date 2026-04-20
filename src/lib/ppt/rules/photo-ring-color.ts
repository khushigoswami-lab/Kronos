import {
  colorStatusToHex as _colorStatusToHex,
  prevMonthKeyFromMeetingDate as _prevMonthKeyFromMeetingDate,
} from "./photo-ring-color.mjs";

export type ColorStatus = "GREEN" | "AMBER" | "RED" | "GREY";

export function colorStatusToHex(colorStatus: ColorStatus | string | null | undefined): string | null {
  return _colorStatusToHex(colorStatus) as string | null;
}

export function prevMonthKeyFromMeetingDate(
  meetingDate: string | null | undefined,
  referenceNow?: Date,
): string {
  return _prevMonthKeyFromMeetingDate(meetingDate, referenceNow) as string;
}
