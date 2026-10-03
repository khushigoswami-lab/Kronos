"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Trash2,
  Video,
  ImageIcon,
} from "lucide-react";

interface WeeklyPresentationCardProps {
  chapterId: string;
  index: number;
  card: Record<string, string>;
  allNames: string[];
  onUpdate: (index: number, key: string, value: string) => void;
  onRemove: (index: number) => void;
  onFileUpload: (index: number, key: string, file: File) => Promise<string | null>;
  canRemove: boolean;
}

export function WeeklyPresentationCard({
  chapterId,
  index,
  card,
  allNames,
  onUpdate,
  onRemove,
  onFileUpload,
  canRemove,
}: WeeklyPresentationCardProps) {
  const timerDuration = parseInt(card.timer || "30", 10) || 30;
  const [timeLeft, setTimeLeft] = useState(timerDuration);
  const [isRunning, setIsRunning] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Timer overlay options
  const [timerPosition, setTimerPosition] = useState("bottom-right");
  const [timerShape, setTimerShape] = useState("rectangle");
  const [timerSize, setTimerSize] = useState("large");
  const [timerBar, setTimerBar] = useState(true);

  // Timer logic
  const startTimer = useCallback(() => {
    setIsRunning(true);
    setHasStarted(true);

    // Play video if exists
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play();
    }
  }, []);

  const pauseTimer = useCallback(() => {
    setIsRunning(false);
    if (videoRef.current) {
      videoRef.current.pause();
    }
  }, []);

  const resetTimer = useCallback(() => {
    setIsRunning(false);
    setHasStarted(false);
    setTimeLeft(timerDuration);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, [timerDuration]);

  // Countdown interval
  useEffect(() => {
    if (isRunning && timeLeft > 0) {
      intervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setIsRunning(false);
            // Stop video when timer ends
            if (videoRef.current) {
              videoRef.current.pause();
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isRunning, timeLeft]);

  // Reset timer when duration changes
  useEffect(() => {
    if (!hasStarted) {
      setTimeLeft(timerDuration);
    }
  }, [timerDuration, hasStarted]);

  // First retain the source as a chapter-owned asset. The countdown endpoint
  // receives only that managed identity and returns another private asset.
  const processWithCountdown = async (file: File, fieldKey: string) => {
    setIsProcessing(true);
    // Show local preview for videos
    if (file.type.startsWith("video/")) {
      const url = URL.createObjectURL(file);
      setVideoPreviewUrl(url);
    }

    try {
      const sourceUrl = await onFileUpload(index, fieldKey, file);
      const assetMatch = sourceUrl?.match(/^\/api\/chapters\/[^/]+\/ppt-assets\/([^/?#]+)$/);
      if (!assetMatch) return;
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/countdown-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId: decodeURIComponent(assetMatch[1]),
          duration: timerDuration,
          timerStyle: "countdown",
          timerPosition,
          timerSize,
          timerBar,
          timerShape,
        }),
      });
      const data = await res.json();
      if (res.ok && data.asset?.url) {
        // Always store as video_path since the output is a video (even from photo)
        onUpdate(index, "video_path", data.asset.url);
        if (file.type.startsWith("image/")) {
          onUpdate(index, "photo", ""); // clear photo since it's now a video
        }
      } else {
        console.error("Processing failed:", data.error ?? "unknown error");
      }
    } catch {
      // The source upload is retained even if rendering is unavailable.
    } finally {
      setIsProcessing(false);
    }
  };

  // Clean up object URL
  useEffect(() => {
    return () => {
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
      }
    };
  }, [videoPreviewUrl]);

  // Timer visual calculations
  const progress = ((timerDuration - timeLeft) / timerDuration) * 100;
  const circumference = 2 * Math.PI * 54;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const isTimerDone = timeLeft === 0;
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800/50">
        <span className="text-xs font-medium text-gray-500">
          Presenter {index + 1}
        </span>
        {canRemove && (
          <Button
            variant="ghost"
            size="sm"
            className="text-gray-400 hover:text-red-500 h-7 px-2"
            onClick={() => onRemove(index)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {/* Form fields row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-gray-500">Presenter Name</Label>
            <Select
              value={card.name || ""}
              onValueChange={(v) => onUpdate(index, "name", v)}
            >
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="Select presenter" />
              </SelectTrigger>
              <SelectContent>
                {allNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-gray-500">Company Name</Label>
            <Input
              className="mt-1"
              placeholder="Company"
              value={card.company || ""}
              onChange={(e) => onUpdate(index, "company", e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs text-gray-500">Business Type</Label>
            <Input
              className="mt-1"
              placeholder="e.g. IT Services"
              value={card.business_type || ""}
              onChange={(e) => onUpdate(index, "business_type", e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs text-gray-500">Next Presenter</Label>
            <Select
              value={card.next_presenter || ""}
              onValueChange={(v) => onUpdate(index, "next_presenter", v)}
            >
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="Next presenter" />
              </SelectTrigger>
              <SelectContent>
                {allNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Timer Duration */}
        <div className="flex items-center gap-3">
          <Label className="text-xs text-gray-500 whitespace-nowrap">Timer</Label>
          <div className="flex items-center gap-2">
            {[30, 45, 60].map((sec) => (
              <button
                key={sec}
                onClick={() => {
                  onUpdate(index, "timer", String(sec));
                  resetTimer();
                }}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                  timerDuration === sec
                    ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                }`}
              >
                {sec}s
              </button>
            ))}
            <Input
              type="number"
              className="w-20 h-8 text-xs"
              value={card.timer || "30"}
              onChange={(e) => {
                onUpdate(index, "timer", e.target.value);
                resetTimer();
              }}
              min={5}
              max={120}
            />
          </div>
        </div>

        {/* Timer + Media Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Countdown Timer */}
          <div className="flex flex-col items-center">
            <div className="relative w-36 h-36">
              {/* Background circle */}
              <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  className="text-gray-200 dark:text-gray-700"
                />
                {/* Progress circle */}
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className={`transition-all duration-1000 ease-linear ${
                    isTimerDone
                      ? "text-red-500"
                      : timeLeft <= 5
                      ? "text-red-500"
                      : timeLeft <= 10
                      ? "text-amber-500"
                      : "text-green-500"
                  }`}
                  stroke="currentColor"
                />
              </svg>
              {/* Timer text */}
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  className={`text-3xl font-bold tabular-nums ${
                    isTimerDone
                      ? "text-red-500"
                      : timeLeft <= 5
                      ? "text-red-500 animate-pulse"
                      : "text-gray-900 dark:text-white"
                  }`}
                >
                  {minutes > 0 ? `${minutes}:${String(seconds).padStart(2, "0")}` : seconds}
                </span>
                <span className="text-[10px] text-gray-400 uppercase tracking-wider">
                  {isTimerDone ? "Time's up!" : isRunning ? "Running" : "seconds"}
                </span>
              </div>
            </div>

            {/* Timer controls */}
            <div className="flex items-center gap-2 mt-3">
              {!isRunning ? (
                <Button
                  size="sm"
                  onClick={startTimer}
                  disabled={isTimerDone}
                  className="gap-1"
                >
                  <Play className="h-3 w-3" />
                  {hasStarted ? "Resume" : "Start"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={pauseTimer}
                  className="gap-1"
                >
                  <Pause className="h-3 w-3" />
                  Pause
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={resetTimer}
                className="gap-1 text-gray-500"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            </div>
          </div>

          {/* Media Upload + Preview */}
          <div className="space-y-3">
            {/* Upload — photo or video, both get countdown overlay */}
            <div>
              <Label className="text-xs text-gray-500">
                Upload Photo or Video
                <span className="text-gray-400 ml-1">(countdown overlay will be added)</span>
              </Label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  ref={photoInputRef}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) processWithCountdown(f, "photo");
                  }}
                />
                <input
                  type="file"
                  accept="video/*"
                  ref={videoInputRef}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) processWithCountdown(f, "video_path");
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isProcessing}
                  className="gap-1"
                >
                  <ImageIcon className="h-3 w-3" />
                  Photo
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={isProcessing}
                  className="gap-1"
                >
                  <Video className="h-3 w-3" />
                  Video
                </Button>
                {isProcessing && (
                  <span className="text-xs text-amber-600 flex items-center gap-1 animate-pulse">
                    Processing {timerDuration}s countdown...
                  </span>
                )}
                {!isProcessing && card.video_path && (
                  <span className="text-xs text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Ready with countdown
                  </span>
                )}
              </div>
            </div>

            {/* Timer overlay options */}
            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <p className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">Countdown Overlay Options</p>
              <div className="flex flex-wrap gap-2">
                {/* Position */}
                <div>
                  <Label className="text-[10px] text-gray-400">Position</Label>
                  <div className="flex gap-1 mt-0.5">
                    {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((pos) => (
                      <button
                        key={pos}
                        onClick={() => setTimerPosition(pos)}
                        className={`px-2 py-0.5 rounded text-[10px] ${
                          timerPosition === pos
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-500"
                        }`}
                      >
                        {pos.replace("-", " ")}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Shape */}
                <div>
                  <Label className="text-[10px] text-gray-400">Shape</Label>
                  <div className="flex gap-1 mt-0.5">
                    {(["rectangle", "circle", "none"] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setTimerShape(s)}
                        className={`px-2 py-0.5 rounded text-[10px] ${
                          timerShape === s
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-500"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Size */}
                <div>
                  <Label className="text-[10px] text-gray-400">Text Size</Label>
                  <div className="flex gap-1 mt-0.5">
                    {(["small", "medium", "large"] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setTimerSize(s)}
                        className={`px-2 py-0.5 rounded text-[10px] ${
                          timerSize === s
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-500"
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Progress bar */}
                <div>
                  <Label className="text-[10px] text-gray-400">Progress Bar</Label>
                  <div className="flex gap-1 mt-0.5">
                    <button
                      onClick={() => setTimerBar(!timerBar)}
                      className={`px-2 py-0.5 rounded text-[10px] ${
                        timerBar
                          ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                          : "bg-gray-100 dark:bg-gray-800 text-gray-500"
                      }`}
                    >
                      {timerBar ? "On" : "Off"}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Video preview */}
            {videoPreviewUrl && (
              <div className="rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                <video
                  ref={videoRef}
                  src={videoPreviewUrl}
                  className="w-full max-h-40 object-contain bg-black"
                  muted
                  playsInline
                  onTimeUpdate={() => {
                    if (videoRef.current && videoRef.current.currentTime >= timerDuration) {
                      videoRef.current.pause();
                      videoRef.current.currentTime = timerDuration;
                    }
                  }}
                />
                <div className="px-2 py-1 bg-gray-50 dark:bg-gray-800/50 text-[10px] text-gray-500">
                  Video trimmed to {timerDuration}s with countdown overlay
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
