"use client";

import { useRef, useState, useCallback } from "react";
import { useChapterAudioTrack, useDeleteChapterAudioTrack } from "@/hooks/useChapterAudioTrack";
import { useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Music, Trash2, RefreshCw, Download } from "lucide-react";
import { toast } from "sonner";

const ACCEPTED_MIMES = ["audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/wave", "audio/ogg", "audio/aac"];
const MAX_BYTES = 30 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

interface MeetingAudioCardProps {
  chapterId: string;
}

export function MeetingAudioCard({ chapterId }: MeetingAudioCardProps) {
  const { data: track, isLoading } = useChapterAudioTrack(chapterId);
  const deleteTrack = useDeleteChapterAudioTrack();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [testingPpt, setTestingPpt] = useState(false);

  const uploadFile = useCallback(
    async (file: File) => {
      if (!ACCEPTED_MIMES.includes(file.type)) {
        setError("Unsupported file type. Upload an MP3, WAV, AAC, OGG, or M4A file.");
        return;
      }
      if (file.size > MAX_BYTES) {
        setError(`File too large (${formatBytes(file.size)}). Max 30 MB.`);
        return;
      }
      setError(null);
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`/api/chapters/${chapterId}/audio-tracks`, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error ?? `Upload failed (${res.status})`);
        }
        await queryClient.invalidateQueries({ queryKey: ["chapter-audio-track", chapterId] });
        toast.success("Audio track uploaded");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [chapterId, queryClient],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void uploadFile(file);
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadFile(file);
  };

  const handleDelete = async () => {
    if (!track) return;
    setConfirmDeleteOpen(false);
    try {
      await deleteTrack.mutateAsync({ chapterId, trackId: track.id });
      toast.success("Audio track deleted");
    } catch {
      toast.error("Failed to delete audio track");
    }
  };

  const handleTestInPpt = async () => {
    setTestingPpt(true);
    try {
      const res = await fetch(`/api/ppt?action=generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slideType: "weekly_presentation",
          chapterId,
          useAudio: true,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? "Generation failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "weekly-test.pptx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test generation failed");
    } finally {
      setTestingPpt(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Music className="h-4 w-4 text-muted-foreground" />
            Weekly Presentation
          </CardTitle>
          <CardDescription>30 second countdown background music</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading&hellip;
            </div>
          ) : track ? (
            <div className="space-y-3">
              <div className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground truncate">{track.filename}</span>
                {" · "}
                {formatBytes(track.sizeBytes)}
                {" · "}
                {formatDate(track.createdAt)}
              </div>
              <audio
                key={track.id}
                src={track.streamUrl}
                controls
                className="w-full rounded-md h-10"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px]"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  Replace
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  disabled={testingPpt}
                  onClick={() => void handleTestInPpt()}
                  className="min-h-[44px]"
                >
                  {testingPpt ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Test in PPT
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={deleteTrack.isPending}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="min-h-[44px]"
                >
                  {deleteTrack.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4 mr-2" />
                  )}
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">No audio track configured</p>
              <div
                role="button"
                tabIndex={0}
                aria-label="Upload audio track"
                className={[
                  "border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors",
                  dragActive
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary hover:bg-muted/50",
                ].join(" ")}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
                }}
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
              >
                {uploading ? (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span className="text-sm">Uploading&hellip;</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Music className="h-6 w-6" />
                    <span className="text-sm">Drop MP3 / WAV / AAC here or click to upload</span>
                    <span className="text-xs">Max 30 MB</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </CardContent>
      </Card>

      {/* Hidden file input shared for both initial upload and replace */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_MIMES.join(",")}
        className="sr-only"
        onChange={handleFileChange}
        disabled={uploading}
        aria-hidden
      />

      {/* Delete confirmation dialog */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete audio track?</DialogTitle>
            <DialogDescription>
              This will permanently remove the audio track from the Weekly Presentation countdown. The next generated PPT will have a silent countdown.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
