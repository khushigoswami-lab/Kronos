"use client";

import type { FieldProps } from "./types";
import { TextField } from "./TextField";
import { TextareaField } from "./TextareaField";
import { ImageUploadField } from "./ImageUploadField";
import { VideoUploadField } from "./VideoUploadField";
import { PptxUploadField } from "./PptxUploadField";
import { StatListField } from "./StatListField";
import { PersonListField } from "./PersonListField";

export function DynamicField(props: FieldProps) {
  switch (props.field.type) {
    case "text":
      return <TextField {...(props as FieldProps<string>)} />;
    case "textarea":
      return <TextareaField {...(props as FieldProps<string>)} />;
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

export type { FieldProps, PythonFieldDef, StatItem, PersonItem } from "./types";
export { TextField } from "./TextField";
export { TextareaField } from "./TextareaField";
export { ImageUploadField } from "./ImageUploadField";
export { VideoUploadField } from "./VideoUploadField";
export { PptxUploadField } from "./PptxUploadField";
export { StatListField } from "./StatListField";
export { PersonListField } from "./PersonListField";
export { uploadFile, uploadFileWithProgress } from "./upload";
