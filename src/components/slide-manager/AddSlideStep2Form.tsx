"use client";

/**
 * R10 / M31 — step 2 of the Add Slide dialog.
 *
 * This is the controlled, presentational form rendered after the user picks
 * one of the 5 option cards in step 1. It owns the per-option fields, the
 * universal optional title, the slide-name input, and the section selector.
 *
 * On submit, it builds the request payload that maps the user's option to
 * the corresponding (slideType, templateKey, config) triple and calls
 * `onSubmit`. The parent (`AddSlideDialog`) then forwards that to the API
 * via the existing useCreateSlide mutation.
 *
 * Note on file uploads:
 *
 * The new slide doesn't exist in the DB yet at form-submit time, and the
 * existing `/api/chapters/:chapterId/slide-content/:slideId/upload` endpoint
 * requires a real slideId. So this form only stages the chosen file (with
 * MIME validation done locally for early rejection). After the slide is
 * created, the user opens the existing pencil/edit panel (SlideContentPanel)
 * and uploads the file there. The form itself does NOT call any upload API.
 *
 * The file inputs exist in the UI as a forward-looking convenience and
 * MIME hint; if the user picks a file, we surface the filename so they
 * know what to upload after creation. This keeps the architecture simple
 * (single chapter-scoped upload endpoint, no draft-slide state).
 */

import * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import type { AddSlideOptionValue } from "./AddSlideOptionCard";

export type AddSlideSubmitData = {
  label: string;
  slideType: "STATIC" | "DESIGNATION";
  section: string;
  templateKey: string;
  config: Record<string, unknown>;
  /**
   * R12-followup: file picked in step 2. AddSlideDialog finishes the
   * upload using the freshly-created slideId and rewrites config[fieldKey]
   * to the resulting `/uploads/...` URL. Without this, the staged filename
   * was left in `config.*_pending_filename` and the deck silently rendered
   * without the asset until the admin re-opened the pencil to upload.
   */
  pendingUpload?: {
    file: File;
    fieldKey: "image" | "video_path" | "pptx_path";
  } | null;
};

export interface AddSlideStep2FormProps {
  option: AddSlideOptionValue;
  sections: string[];
  defaultSection?: string;
  isPending: boolean;
  onCancel: () => void;
  onBack: () => void;
  onSubmit: (data: AddSlideSubmitData) => void;
}

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime";
const PPTX_ACCEPT =
  ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation";

const ALLOWED_IMAGE = IMAGE_ACCEPT.split(",");
const ALLOWED_VIDEO = VIDEO_ACCEPT.split(",");
const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function validateFileMime(
  file: File | null | undefined,
  category: "image" | "video" | "pptx",
): string | null {
  if (!file) return null;
  if (category === "image") {
    if (ALLOWED_IMAGE.includes(file.type)) return null;
    return "Unsupported image type. Use JPG, PNG, WebP, or GIF.";
  }
  if (category === "video") {
    if (ALLOWED_VIDEO.includes(file.type)) return null;
    return "Unsupported video type. Use MP4, WebM, or QuickTime.";
  }
  // pptx — browsers may report octet-stream, so also accept .pptx by name.
  if (file.type === PPTX_MIME) return null;
  if (file.name.toLowerCase().endsWith(".pptx")) return null;
  return "Unsupported file type. Use a .pptx file.";
}

export function AddSlideStep2Form({
  option,
  sections,
  defaultSection,
  isPending,
  onCancel,
  onBack,
  onSubmit,
}: AddSlideStep2FormProps) {
  // Universal fields.
  const [label, setLabel] = useState("");
  const [section, setSection] = useState(defaultSection || sections[0] || "");
  const [title, setTitle] = useState("");

  // Per-option fields.
  const [bodyText, setBodyText] = useState(""); // option a
  const [imageFile, setImageFile] = useState<File | null>(null); // option b
  const [imageError, setImageError] = useState<string | null>(null);
  const [fullSlide, setFullSlide] = useState(true); // option b — legacy default
  const [designationKind, setDesignationKind] = useState<"single" | "multi">(
    "single",
  ); // option c
  const [videoFile, setVideoFile] = useState<File | null>(null); // option d
  const [videoError, setVideoError] = useState<string | null>(null);
  const [fullBleed, setFullBleed] = useState(false); // option d
  const [pptxFile, setPptxFile] = useState<File | null>(null); // option e
  const [pptxError, setPptxError] = useState<string | null>(null);

  function handleSubmit() {
    if (!label.trim()) return;
    const trimmedTitle = title.trim();
    const config: Record<string, unknown> = {};
    if (trimmedTitle) config.title = trimmedTitle;

    let slideType: "STATIC" | "DESIGNATION" = "STATIC";
    let templateKey = "blank";
    let pendingUpload: AddSlideSubmitData["pendingUpload"] = null;

    switch (option) {
      case "a":
        templateKey = "blank";
        if (bodyText.trim()) config.body_text = bodyText.trim();
        break;
      case "b":
        templateKey = "image_slide";
        // Round 9 baseline stored full_slide as the string "true" for the
        // legacy "phones on silent" default. Preserve that wire shape.
        config.full_slide = fullSlide ? "true" : "false";
        if (imageFile) {
          // Stash the filename for the in-flight UI feedback; the parent
          // dialog actually uploads + writes config.image post-create.
          config.image_pending_filename = imageFile.name;
          pendingUpload = { file: imageFile, fieldKey: "image" };
        }
        break;
      case "c":
        slideType = "DESIGNATION";
        templateKey = designationKind === "single" ? "single_person" : "multi_person";
        config.kind = designationKind;
        break;
      case "d":
        templateKey = "video";
        config.full_bleed = fullBleed;
        if (videoFile) {
          config.video_pending_filename = videoFile.name;
          pendingUpload = { file: videoFile, fieldKey: "video_path" };
        }
        break;
      case "e":
        templateKey = "external_pptx";
        if (pptxFile) {
          config.pptx_pending_filename = pptxFile.name;
          pendingUpload = { file: pptxFile, fieldKey: "pptx_path" };
        }
        break;
    }

    onSubmit({
      label: label.trim(),
      slideType,
      section,
      templateKey,
      config,
      pendingUpload,
    });
  }

  return (
    <div className="space-y-4 py-2">
      {/* Slide name — required */}
      <div className="space-y-2">
        <Label htmlFor="r10-slide-name">
          Slide Name <span className="text-destructive">*</span>
        </Label>
        <Input
          id="r10-slide-name"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="e.g., Special Announcement"
          autoFocus
        />
      </div>

      {/* Section selector */}
      <div className="space-y-2">
        <Label htmlFor="r10-section">Section</Label>
        <Select value={section} onValueChange={setSection}>
          <SelectTrigger id="r10-section">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sections.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Universal optional title */}
      <div className="space-y-2">
        <Label htmlFor="r10-title">Title</Label>
        <Input
          id="r10-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Optional — slide title shown at top"
        />
      </div>

      {/* Per-option fields */}
      {option === "a" && (
        <div className="space-y-2">
          <Label htmlFor="r10-body-text">Body Text</Label>
          <textarea
            id="r10-body-text"
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="Optional — centered body copy"
            className="flex min-h-[6rem] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      )}

      {option === "b" && (
        <>
          <div className="space-y-2">
            <Label htmlFor="r10-image-file">Image</Label>
            <input
              id="r10-image-file"
              type="file"
              accept={IMAGE_ACCEPT}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                const err = validateFileMime(f, "image");
                setImageError(err);
                setImageFile(err ? null : f);
              }}
              className="block w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-secondary/80"
            />
            {imageError && (
              <p className="text-xs text-destructive">{imageError}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Uploads with the slide — no extra step.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              id="r10-full-slide"
              checked={fullSlide}
              onCheckedChange={setFullSlide}
            />
            <Label htmlFor="r10-full-slide" className="cursor-pointer">
              Full Slide (image fills the safe zone)
            </Label>
          </div>
        </>
      )}

      {option === "c" && (
        <div className="space-y-2">
          <Label>Designation Kind</Label>
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="r10-designation-kind"
                value="single"
                checked={designationKind === "single"}
                onChange={() => setDesignationKind("single")}
                className="h-4 w-4"
              />
              <span className="text-sm">Single Member</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="r10-designation-kind"
                value="multi"
                checked={designationKind === "multi"}
                onChange={() => setDesignationKind("multi")}
                className="h-4 w-4"
              />
              <span className="text-sm">Multiple Members</span>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Assign the role on the Designations page after creating the slide.
          </p>
        </div>
      )}

      {option === "d" && (
        <>
          <div className="space-y-2">
            <Label htmlFor="r10-video-file">Video File</Label>
            <input
              id="r10-video-file"
              type="file"
              accept={VIDEO_ACCEPT}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                const err = validateFileMime(f, "video");
                setVideoError(err);
                setVideoFile(err ? null : f);
              }}
              className="block w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-secondary/80"
            />
            {videoError && (
              <p className="text-xs text-destructive">{videoError}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Uploads with the slide — no extra step.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              id="r10-full-bleed"
              checked={fullBleed}
              onCheckedChange={setFullBleed}
            />
            <Label htmlFor="r10-full-bleed" className="cursor-pointer">
              Full Bleed (video covers the entire slide)
            </Label>
          </div>
        </>
      )}

      {option === "e" && (
        <div className="space-y-2">
          <Label htmlFor="r10-pptx-file">Presentation File</Label>
          <input
            id="r10-pptx-file"
            type="file"
            accept={PPTX_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              const err = validateFileMime(f, "pptx");
              setPptxError(err);
              setPptxFile(err ? null : f);
            }}
            className="block w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-secondary/80"
          />
          {pptxError && <p className="text-xs text-destructive">{pptxError}</p>}
          <p className="text-xs text-muted-foreground">
            Upload happens after the slide is created (open the pencil icon).
          </p>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex items-center justify-between gap-2 pt-2">
        <Button variant="ghost" onClick={onBack} disabled={isPending}>
          Back
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!label.trim() || isPending}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Add Slide
          </Button>
        </div>
      </div>
    </div>
  );
}
