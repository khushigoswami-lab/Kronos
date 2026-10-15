"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileText, Image as ImageIcon, Crown as CrownIcon, Video, Presentation } from "lucide-react";
import { AddSlideOptionCard } from "./AddSlideOptionCard";
import { AddSlideStep2Form, type AddSlideSubmitData } from "./AddSlideStep2Form";
import { SLIDE_SECTIONS } from "@/lib/ppt-slides";
import type { AddSlideOptionValue } from "@/components/slide-manager/AddSlideOptionCard";
import { SlideCreateError, type SlideDefinition } from "@/hooks/useSlideDefinitions";

export interface OptionDef {
  value: AddSlideOptionValue;
  label: string;
  description: string;
  icon: React.ReactNode;
}

export const OPTION_DEFINITIONS: OptionDef[] = [
  {
    value: "a",
    label: "Blank / Text",
    description: "Title, subtitle, and body text with your chapter's theme.",
    icon: <FileText className="h-4 w-4" />,
  },
  {
    value: "b",
    label: "Blank + Image",
    description: "Themed canvas with an uploaded image (logos, banners, art).",
    icon: <ImageIcon className="h-4 w-4" />,
  },
  {
    value: "c",
    label: "Designation",
    description: "Role slide for one or multiple members; assigned later.",
    icon: <CrownIcon className="h-4 w-4" />,
  },
  {
    value: "d",
    label: "Video",
    description: "Embedded video clip with optional full-bleed mode.",
    icon: <Video className="h-4 w-4" />,
  },
  {
    value: "e",
    label: "PowerPoint Embed",
    description: "Click-to-launch external .pptx during the meeting.",
    icon: <Presentation className="h-4 w-4" />,
  },
];

export interface AddSlideDialogProps {
  open: boolean;
  onClose: () => void;
  onAdd: (data: {
    label: string;
    slideType: string;
    section: string;
    templateKey: string;
    config?: Record<string, unknown>;
    displayOrder?: number;
    pendingUpload?: {
      file: File;
      fieldKey: "image" | "video_path" | "pptx_path";
    } | null;
  }) => void | Promise<unknown>;
  sections: string[];
  isPending: boolean;
  slides?: SlideDefinition[];
}

export function AddSlideDialog({ open, onClose, onAdd, sections, isPending }: AddSlideDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [option, setOption] = useState<AddSlideOptionValue | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const submission = useRef<{ cancelled: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setOption(null);
    setCreateError(null);
    return () => {
      if (submission.current) submission.current.cancelled = true;
    };
  }, [open]);

  const handleClose = () => {
    // Dismissal keeps its existing meaning; late results must not affect a new draft.
    if (submission.current) submission.current.cancelled = true;
    onClose();
  };

  const handleOptionPick = (v: AddSlideOptionValue) => {
    setOption(v);
    setStep(2);
  };

  const handleBack = () => {
    setStep(1);
    setOption(null);
    setCreateError(null);
  };

  const handleSubmit = async (data: AddSlideSubmitData) => {
    // Ref closes the same-tick gap before React or the mutation pending prop updates.
    if (submission.current || isPending) return;
    const attempt = { cancelled: false };
    submission.current = attempt;
    setIsSubmitting(true);
    setCreateError(null);
    try {
      const result = onAdd({
        label: data.label,
        slideType: data.slideType,
        section: data.section,
        templateKey: data.templateKey,
        config: data.config,
        pendingUpload: data.pendingUpload,
      });
      if (result) await result;
      if (!attempt.cancelled) onClose();
    } catch (error) {
      if (!attempt.cancelled) {
        setCreateError(error instanceof SlideCreateError && error.code
          ? error.message
          : "Failed to create slide. Your draft is kept. Check the slide list before trying again.");
      }
    } finally {
      submission.current = null;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="max-w-2xl" aria-busy={isPending || isSubmitting}>
        <DialogHeader>
          <DialogTitle>{step === 1 ? "Add a Slide" : "Slide Details"}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground pt-1">
            {step === 1
              ? "Pick a slide type. You can edit and upload assets after creation."
              : "Fill in the details. The slide is placed at the end of the chosen section."}
          </DialogDescription>
        </DialogHeader>

        {createError && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {createError}
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            {OPTION_DEFINITIONS.map((opt) => (
              <AddSlideOptionCard
                key={opt.value}
                value={opt.value}
                label={opt.label}
                description={opt.description}
                icon={opt.icon}
                selected={option === opt.value}
                onClick={() => handleOptionPick(opt.value)}
              />
            ))}
          </div>
        )}

        {step === 2 && option && (
          <AddSlideStep2Form
            option={option}
            sections={sections.length ? sections : SLIDE_SECTIONS.slice()}
            defaultSection={sections[0]}
            isPending={isPending || isSubmitting}
            onCancel={handleClose}
            onBack={handleBack}
            onSubmit={handleSubmit}
          />
        )}

        {step === 1 && (
          <DialogFooter>
            <Button variant="outline" onClick={handleClose}>Cancel</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
