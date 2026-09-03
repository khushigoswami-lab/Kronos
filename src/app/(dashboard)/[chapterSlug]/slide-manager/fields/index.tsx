"use client";

import type { FieldProps } from "./types";
import { TextField } from "./TextField";
import { TextareaField } from "./TextareaField";
import { NumberField } from "./NumberField";
import { ImageUploadField } from "./ImageUploadField";
import { VideoUploadField } from "./VideoUploadField";
import { PptxUploadField } from "./PptxUploadField";
import { StatListField } from "./StatListField";
import { PersonListField } from "./PersonListField";
import { VisitorListField } from "./VisitorListField";
import { SlotListField } from "./SlotListField";
import { SponsorVideosField } from "./SponsorVideosField";
import { PowerSlotsField, type PowerSlotItem } from "./PowerSlotsField";

export function DynamicField(props: FieldProps) {
  switch (props.field.type) {
    case "text":
      return <TextField {...(props as FieldProps<string>)} />;
    case "textarea":
      return <TextareaField {...(props as FieldProps<string>)} />;
    case "number":
      return <NumberField {...(props as FieldProps<string>)} />;
    case "video":
      return <VideoUploadField {...(props as FieldProps<string>)} />;
    case "pptx":
      return <PptxUploadField {...(props as FieldProps<string>)} />;
    case "photo":
    case "image":
      return <ImageUploadField {...(props as FieldProps<string>)} />;
    case "stat_list":
      return <StatListField {...(props as FieldProps<import("./types").StatItem[]>)} />;
    case "person_list":
      return <PersonListField {...(props as FieldProps<import("./types").PersonItem[]>)} />;
    case "visitor_list":
      return <VisitorListField {...(props as FieldProps<import("./types").VisitorItem[]>)} />;
    case "slot_list":
      return <SlotListField {...(props as FieldProps<import("./types").SlotItem[]>)} />;
    case "sponsor_videos":
      return <SponsorVideosField {...(props as FieldProps<Record<string, string>>)} />;
    case "power_slots":
      return <PowerSlotsField {...(props as FieldProps<PowerSlotItem[]>)} />;
    case "hidden":
      return null;
    default:
      return (
        <div className="text-xs text-amber-600 border border-amber-300 rounded p-2">
          Unknown field type: <code>{(props.field as { type: string }).type}</code>
        </div>
      );
  }
}

export type {
  FieldProps,
  PythonFieldDef,
  StatItem,
  PersonItem,
  VisitorItem,
  SlotItem,
} from "./types";
export { TextField } from "./TextField";
export { TextareaField } from "./TextareaField";
export { NumberField } from "./NumberField";
export { ImageUploadField } from "./ImageUploadField";
export { VideoUploadField } from "./VideoUploadField";
export { PptxUploadField } from "./PptxUploadField";
export { StatListField } from "./StatListField";
export { PersonListField } from "./PersonListField";
export { VisitorListField } from "./VisitorListField";
export { SlotListField } from "./SlotListField";
export { SponsorVideosField } from "./SponsorVideosField";
export { PowerSlotsField } from "./PowerSlotsField";
export type { PowerSlotItem } from "./PowerSlotsField";
export { uploadFile, uploadFileWithProgress } from "./upload";
