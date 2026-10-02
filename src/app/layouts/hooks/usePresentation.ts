"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  PresentationDocument,
  PresentationSlideDocument,
  PresentationElement,
  PresentationBackground,
} from "@/lib/ppt/presentation";
import { useUndoRedo } from "./useUndoRedo";

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

export type PresentationHeader = {
  id: string;
  chapterId: string;
  name: string;
  description: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { slides: number };
};

export type PresentationFull = PresentationHeader & {
  slides: (PresentationSlideDocument & {
    id: string;
    masterLayout?: { id: string; name: string; document: unknown } | null;
  })[];
};

export type UsePresentationReturn = {
  presentations: PresentationHeader[];
  activePresentation: PresentationFull | null;
  activeSlideIndex: number;
  activeSlide: PresentationSlideDocument | null;
  selectionId: string | null;
  saveStatus: SaveStatus;
  isLoading: boolean;

  // Presentation Level
  selectPresentation: (id: string) => Promise<void>;
  createPresentation: (name?: string) => Promise<PresentationFull>;
  savePresentation: () => Promise<void>;
  deletePresentation: (id: string) => Promise<void>;

  // Slide Level
  selectSlide: (index: number) => void;
  addSlide: (masterLayoutId?: string | null) => void;
  deleteSlide: (index: number) => void;
  duplicateSlide: (index: number) => void;
  updateSlide: (index: number, partial: Partial<PresentationSlideDocument>) => void;
  reorderSlides: (startIndex: number, endIndex: number) => void;
  setSlideLayout: (index: number, masterLayoutId: string | null) => void;
  setSlideBackground: (background: PresentationBackground) => void;

  // Element Level
  setSelection: (id: string | null) => void;
  addElement: (el: PresentationElement) => void;
  updateElement: (id: string, partial: Partial<PresentationElement>) => void;
  removeElement: (id: string) => void;
  bringForward: (id: string) => void;
  sendBackward: (id: string) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;

  // History
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  isDirty: boolean;
};

function presentationUrl(chapterId: string, presentationId?: string): string {
  const path = presentationId
    ? `/api/presentations/${encodeURIComponent(presentationId)}`
    : "/api/presentations";
  return `${path}?${new URLSearchParams({ chapterId }).toString()}`;
}

export function usePresentation(chapterId: string | null): UsePresentationReturn {
  const [presentations, setPresentations] = useState<PresentationHeader[]>([]);
  const [activePresId, setActivePresId] = useState<string | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [selectionId, setSelectionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle" });
  const requestGeneration = useRef(0);

  const initialDoc: PresentationFull = useMemo(
    () => ({
      id: "temp",
      chapterId: "default",
      name: "New Presentation",
      description: null,
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      slides: [
        {
          id: "temp-slide-1",
          displayOrder: 0,
          title: "Slide 1",
          masterLayoutId: null,
          background: { type: "color", value: "#FFFFFF" },
          elements: [],
        },
      ],
    }),
    []
  );

  const history = useUndoRedo<PresentationFull>(initialDoc);
  const currentPresentation = history.current;
  const activePresentation =
    activePresId && currentPresentation.chapterId === chapterId
      ? currentPresentation
      : null;
  const setPres = history.set;
  const pushPres = history.push;

  const [savedSnapshot, setSavedSnapshot] = useState<PresentationFull>(initialDoc);

  const isDirty = useMemo(
    () =>
      activePresentation !== null &&
      savedSnapshot !== activePresentation &&
      JSON.stringify(savedSnapshot) !== JSON.stringify(activePresentation),
    [savedSnapshot, activePresentation]
  );

  const listPresentations = useCallback(async () => {
    const generation = ++requestGeneration.current;
    if (!chapterId) {
      setPresentations([]);
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const res = await fetch(presentationUrl(chapterId));
      if (!res.ok) return;
      const data = await res.json();
      if (generation !== requestGeneration.current) return;
      setPresentations(data.presentations || []);
    } catch {
      // ignore
    } finally {
      if (generation === requestGeneration.current) setIsLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    setPresentations([]);
    setActivePresId(null);
    setActiveSlideIndex(0);
    setSelectionId(null);
    void listPresentations();
    return () => {
      requestGeneration.current++;
    };
  }, [listPresentations]);

  const loadPresentation = useCallback(
    async (id: string) => {
      if (!chapterId) return;
      const generation = requestGeneration.current;
      try {
        setIsLoading(true);
        const res = await fetch(presentationUrl(chapterId, id));
        if (!res.ok) return;
        const data = await res.json();
        const full: PresentationFull = data.presentation;
        if (generation !== requestGeneration.current || full.chapterId !== chapterId) return;
        setActivePresId(full.id);
        setActiveSlideIndex(0);
        setSelectionId(null);
        history.push(full);
        setSavedSnapshot(full);
      } catch (err) {
        console.error("Failed to load presentation:", err);
      } finally {
        if (generation === requestGeneration.current) setIsLoading(false);
      }
    },
    [chapterId, history]
  );

  const createPresentation = useCallback(
    async (name?: string): Promise<PresentationFull> => {
      if (!chapterId) throw new Error("A chapter context is required");
      const res = await fetch(presentationUrl(chapterId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name || "Untitled Presentation" }),
      });
      if (!res.ok) throw new Error("Failed to create presentation");
      const data = await res.json();
      const created: PresentationFull = data.presentation;
      if (created.chapterId !== chapterId) throw new Error("Presentation chapter mismatch");
      setPresentations((prev) => [created, ...prev]);
      setActivePresId(created.id);
      setActiveSlideIndex(0);
      setSelectionId(null);
      history.push(created);
      setSavedSnapshot(created);
      return created;
    },
    [chapterId, history]
  );

  const savePresentation = useCallback(async () => {
    if (!chapterId || !activePresentation || activePresentation.id === "temp") return;
    setSaveStatus({ kind: "saving" });
    try {
      const res = await fetch(presentationUrl(chapterId, activePresentation.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: activePresentation.name,
          description: activePresentation.description,
          slides: activePresentation.slides,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      const data = await res.json();
      const updated: PresentationFull = data.presentation;
      if (updated.chapterId !== chapterId) throw new Error("Presentation chapter mismatch");
      history.set(updated);
      setSavedSnapshot(updated);
      setSaveStatus({ kind: "saved" });
      listPresentations();
    } catch (err) {
      setSaveStatus({ kind: "error", message: (err as Error).message });
    }
  }, [activePresentation, chapterId, history, listPresentations]);

  const deletePresentation = useCallback(
    async (id: string) => {
      if (!chapterId) return;
      await fetch(presentationUrl(chapterId, id), { method: "DELETE" });
      setPresentations((prev) => prev.filter((p) => p.id !== id));
      if (activePresId === id) {
        const remaining = presentations.filter((p) => p.id !== id);
        if (remaining.length > 0) {
          loadPresentation(remaining[0].id);
        }
      }
    },
    [activePresId, chapterId, presentations, loadPresentation]
  );

  const selectSlide = useCallback(
    (index: number) => {
      if (activePresentation && index >= 0 && index < activePresentation.slides.length) {
        setActiveSlideIndex(index);
        setSelectionId(null);
      }
    },
    [activePresentation]
  );

  const activeSlide: PresentationSlideDocument | null = useMemo(() => {
    return activePresentation?.slides[activeSlideIndex] || null;
  }, [activePresentation, activeSlideIndex]);

  const transactSlide = useCallback(
    (
      updater: (
        slide: PresentationFull["slides"][number],
      ) => PresentationFull["slides"][number],
    ) => {
      if (!activeSlide || !activePresentation) return;
      const updatedSlides = activePresentation.slides.map((s, idx) =>
        idx === activeSlideIndex ? updater(s) : s
      );
      pushPres({ ...activePresentation, slides: updatedSlides });
    },
    [activeSlide, activePresentation, activeSlideIndex, pushPres]
  );

  const addSlide = useCallback(
    (masterLayoutId?: string | null) => {
      if (!activePresentation) return;
      const newSlide: PresentationSlideDocument & { id: string } = {
        id: `slide-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        displayOrder: activePresentation.slides.length,
        title: `Slide ${activePresentation.slides.length + 1}`,
        masterLayoutId: masterLayoutId ?? null,
        background: { type: "color", value: "#FFFFFF" },
        elements: [],
      };
      const updatedSlides = [...activePresentation.slides, newSlide];
      pushPres({ ...activePresentation, slides: updatedSlides });
      setActiveSlideIndex(updatedSlides.length - 1);
      setSelectionId(null);
    },
    [activePresentation, pushPres]
  );

  const deleteSlide = useCallback(
    (index: number) => {
      if (!activePresentation || activePresentation.slides.length <= 1) return; // Keep at least 1 slide
      const updatedSlides = activePresentation.slides.filter((_, idx) => idx !== index);
      pushPres({ ...activePresentation, slides: updatedSlides });
      setActiveSlideIndex(Math.max(0, index - 1));
      setSelectionId(null);
    },
    [activePresentation, pushPres]
  );

  const duplicateSlide = useCallback(
    (index: number) => {
      if (!activePresentation) return;
      const target = activePresentation.slides[index];
      if (!target) return;
      const cloned: PresentationSlideDocument & { id: string } = {
        ...JSON.parse(JSON.stringify(target)),
        id: `slide-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        title: `${target.title ?? "Slide"} (Copy)`,
      };
      // Regenerate fresh unique IDs for all elements on the duplicated slide
      cloned.elements = (cloned.elements || []).map((el) => ({
        ...el,
        id: `el-${el.type}-${Date.now().toString(36)}-${Math.random().toString(36).substr(2, 6)}`,
      }));
      const updatedSlides = [
        ...activePresentation.slides.slice(0, index + 1),
        cloned,
        ...activePresentation.slides.slice(index + 1),
      ];
      pushPres({ ...activePresentation, slides: updatedSlides });
      setActiveSlideIndex(index + 1);
      setSelectionId(null);
    },
    [activePresentation, pushPres]
  );

  const updateSlide = useCallback(
    (index: number, partial: Partial<PresentationSlideDocument>) => {
      if (!activePresentation) return;
      const updatedSlides = activePresentation.slides.map((s, idx) =>
        idx === index ? { ...s, ...partial } : s
      );
      pushPres({ ...activePresentation, slides: updatedSlides });
    },
    [activePresentation, pushPres]
  );

  const reorderSlides = useCallback(
    (startIndex: number, endIndex: number) => {
      if (!activePresentation) return;
      if (
        startIndex < 0 ||
        endIndex < 0 ||
        startIndex >= activePresentation.slides.length ||
        endIndex >= activePresentation.slides.length ||
        startIndex === endIndex
      ) {
        return;
      }
      const slides = [...activePresentation.slides];
      const [moved] = slides.splice(startIndex, 1);
      slides.splice(endIndex, 0, moved);
      const reordered = slides.map((s, idx) => ({ ...s, displayOrder: idx }));
      pushPres({ ...activePresentation, slides: reordered });
      setActiveSlideIndex(endIndex);
    },
    [activePresentation, pushPres]
  );

  const setSlideLayout = useCallback(
    (index: number, masterLayoutId: string | null) => {
      if (!activePresentation) return;
      const updatedSlides = activePresentation.slides.map((s, idx) =>
        idx === index ? { ...s, masterLayoutId } : s
      );
      pushPres({ ...activePresentation, slides: updatedSlides });
    },
    [activePresentation, pushPres]
  );

  const setSlideBackground = useCallback(
    (background: PresentationBackground) => {
      transactSlide((s) => ({ ...s, background }));
    },
    [transactSlide]
  );

  // Element Mutators for active slide
  const addElement = useCallback(
    (el: PresentationElement) => {
      transactSlide((s) => ({ ...s, elements: [...s.elements, el] }));
      setSelectionId(el.id);
    },
    [transactSlide]
  );

  const updateElement = useCallback(
    (id: string, partial: Partial<PresentationElement>) => {
      transactSlide((s) => ({
        ...s,
        elements: s.elements.map((e) =>
          e.id === id ? ({ ...e, ...partial } as PresentationElement) : e
        ),
      }));
    },
    [transactSlide]
  );

  const removeElement = useCallback(
    (id: string) => {
      transactSlide((s) => ({
        ...s,
        elements: s.elements.filter((e) => e.id !== id),
      }));
      if (selectionId === id) setSelectionId(null);
    },
    [transactSlide, selectionId]
  );

  // Z-Order Operations
  const bringForward = useCallback(
    (id: string) => {
      transactSlide((s) => {
        const idx = s.elements.findIndex((e) => e.id === id);
        if (idx === -1 || idx === s.elements.length - 1) return s;
        const els = [...s.elements];
        const [moved] = els.splice(idx, 1);
        els.splice(idx + 1, 0, moved);
        return { ...s, elements: els };
      });
    },
    [transactSlide]
  );

  const sendBackward = useCallback(
    (id: string) => {
      transactSlide((s) => {
        const idx = s.elements.findIndex((e) => e.id === id);
        if (idx <= 0) return s;
        const els = [...s.elements];
        const [moved] = els.splice(idx, 1);
        els.splice(idx - 1, 0, moved);
        return { ...s, elements: els };
      });
    },
    [transactSlide]
  );

  const bringToFront = useCallback(
    (id: string) => {
      transactSlide((s) => {
        const idx = s.elements.findIndex((e) => e.id === id);
        if (idx === -1 || idx === s.elements.length - 1) return s;
        const els = [...s.elements];
        const [moved] = els.splice(idx, 1);
        els.push(moved);
        return { ...s, elements: els };
      });
    },
    [transactSlide]
  );

  const sendToBack = useCallback(
    (id: string) => {
      transactSlide((s) => {
        const idx = s.elements.findIndex((e) => e.id === id);
        if (idx <= 0) return s;
        const els = [...s.elements];
        const [moved] = els.splice(idx, 1);
        els.unshift(moved);
        return { ...s, elements: els };
      });
    },
    [transactSlide]
  );

  return {
    presentations,
    activePresentation,
    activeSlideIndex,
    activeSlide,
    selectionId,
    saveStatus,
    isLoading,

    selectPresentation: loadPresentation,
    createPresentation,
    savePresentation,
    deletePresentation,

    selectSlide,
    addSlide,
    deleteSlide,
    duplicateSlide,
    updateSlide,
    reorderSlides,
    setSlideLayout,
    setSlideBackground,

    setSelection: setSelectionId,
    addElement,
    updateElement,
    removeElement,
    bringForward,
    sendBackward,
    bringToFront,
    sendToBack,

    undo: history.undo,
    redo: history.redo,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    isDirty,
  };
}
