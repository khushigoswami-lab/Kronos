"use client";

import React, { useRef, useState } from "react";
import { Type, Image as ImageIcon, Square, Undo2, Redo2, Sparkles, Upload } from "lucide-react";
import type { LayoutElement } from "@/lib/ppt/master-layout";
import { toast } from "sonner";

interface SlideQuickInsertBarProps {
  onAddText: () => void;
  onAddImage: (assetId: string) => void;
  onAddShape: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  chapterId?: string | null;
  theme?: "dark" | "light";
}

export function SlideQuickInsertBar({
  onAddText,
  onAddImage,
  onAddShape,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  chapterId,
  theme = "dark",
}: SlideQuickInsertBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const toastId = toast.loading("Inserting image onto slide…");

    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, {
        method: "POST",
        body: form,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      const assetId = data.asset?.id || data.assetId;
      onAddImage(assetId);
      toast.success("Image inserted!", { id: toastId });
    } catch (err) {
      toast.error("Failed to insert image", { id: toastId });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const isLight = theme === "light";

  return (
    <div
      className="slide-quick-insert-bar animate-in fade-in slide-in-from-top-2 duration-200"
      style={{
        position: "absolute",
        top: 14,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 210,
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 9999,
        background: isLight ? "rgba(255, 255, 255, 0.94)" : "rgba(15, 23, 42, 0.88)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        border: isLight ? "1px solid rgba(226, 232, 240, 0.85)" : "1px solid rgba(255, 255, 255, 0.12)",
        boxShadow: isLight
          ? "0 4px 12px -2px rgba(0, 0, 0, 0.08), 0 2px 4px -1px rgba(0, 0, 0, 0.04)"
          : "0 8px 24px -4px rgba(0, 0, 0, 0.4), 0 3px 6px -2px rgba(0, 0, 0, 0.2)",
        color: isLight ? "#1e293b" : "#f8fafc",
        fontSize: 12,
        userSelect: "none",
      }}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleUploadImage}
        accept="image/*"
        style={{ display: "none" }}
      />

      <button
        type="button"
        onClick={onAddText}
        className="insert-bar-btn"
        title="Add new text box to slide"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          padding: "4px 10px",
          borderRadius: 9999,
          background: isLight ? "#f8fafc" : "rgba(255,255,255,0.06)",
          border: isLight ? "1px solid #e2e8f0" : "1px solid rgba(255,255,255,0.1)",
          color: "inherit",
          fontWeight: 500,
          fontSize: 11,
          cursor: "pointer",
          transition: "all 0.15s ease",
        }}
      >
        <Type size={12} color="#C8102E" />
        <span>+ Text</span>
      </button>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={isUploading}
        className="insert-bar-btn"
        title="Upload & add image to slide"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          padding: "4px 10px",
          borderRadius: 9999,
          background: isLight ? "#f8fafc" : "rgba(255,255,255,0.06)",
          border: isLight ? "1px solid #e2e8f0" : "1px solid rgba(255,255,255,0.1)",
          color: "inherit",
          fontWeight: 500,
          fontSize: 11,
          cursor: "pointer",
          transition: "all 0.15s ease",
        }}
      >
        <ImageIcon size={12} color="#0284c7" />
        <span>+ Image</span>
      </button>

      <button
        type="button"
        onClick={onAddShape}
        className="insert-bar-btn"
        title="Add rectangle badge to slide"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          padding: "4px 10px",
          borderRadius: 9999,
          background: isLight ? "#f8fafc" : "rgba(255,255,255,0.06)",
          border: isLight ? "1px solid #e2e8f0" : "1px solid rgba(255,255,255,0.1)",
          color: "inherit",
          fontWeight: 500,
          fontSize: 11,
          cursor: "pointer",
          transition: "all 0.15s ease",
        }}
      >
        <Square size={12} color="#059669" />
        <span>+ Shape</span>
      </button>

      <div style={{ width: 1, height: 16, background: isLight ? "#e2e8f0" : "rgba(255,255,255,0.15)", margin: "0 2px" }} />

      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo (Ctrl+Z)"
        style={{
          width: 24,
          height: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 6,
          border: "none",
          background: "transparent",
          color: "inherit",
          opacity: canUndo ? 1 : 0.4,
          cursor: canUndo ? "pointer" : "not-allowed",
        }}
      >
        <Undo2 size={12} />
      </button>

      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
        style={{
          width: 24,
          height: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 6,
          border: "none",
          background: "transparent",
          color: "inherit",
          opacity: canRedo ? 1 : 0.4,
          cursor: canRedo ? "pointer" : "not-allowed",
        }}
      >
        <Redo2 size={12} />
      </button>
    </div>
  );
}
