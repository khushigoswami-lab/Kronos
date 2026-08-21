"use client";

import { useCallback, useMemo, useState } from "react";
import type {
  MasterLayoutDocument,
  LayoutElement,
  LayoutSlot,
  LayoutBackground,
} from "@/lib/ppt/master-layout";
import { useUndoRedo } from "./useUndoRedo";

// A2.2 hook layer between the editor UI and the layout document state.
// Wraps useUndoRedo so element/slot mutations participate in the history
// stack. The Canvas calls `setElement` during drags (no history entry per
// frame), then `commit()` on dragend to push to history.

export type SelectionId = string | null;

export type LayoutDocumentState = {
  doc: MasterLayoutDocument;
  selectionId: SelectionId;
  setSelection: (id: SelectionId) => void;

  // Element mutators (each push to history on commit).
  addElement: (el: LayoutElement) => void;
  updateElement: (id: string, partial: Partial<LayoutElement>) => void;
  updateElementInteractive: (id: string, partial: Partial<LayoutElement>) => void;
  removeElement: (id: string) => void;

  // Slot mutators.
  addSlot: (slot: LayoutSlot) => void;
  updateSlot: (id: string, partial: Partial<LayoutSlot>) => void;
  updateSlotInteractive: (id: string, partial: Partial<LayoutSlot>) => void;
  removeSlot: (id: string) => void;

  // Document-level mutators.
  updateBackground: (background: LayoutBackground) => void;

  // History.
  commitInteractive: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;

  // Dirty tracking — true when current doc differs from last persisted snapshot.
  // Phase A2.4 wires this to actual save endpoints; A2.2 just exposes the state.
  isDirty: boolean;
  markSaved: () => void;
};

export function useLayoutDocument(initial: MasterLayoutDocument): LayoutDocumentState {
  const clonedInitial = useMemo(() => JSON.parse(JSON.stringify(initial)), [initial]);
  const history = useUndoRedo<MasterLayoutDocument>(clonedInitial);
  const [savedSnapshot, setSavedSnapshot] = useState<MasterLayoutDocument>(clonedInitial);
  const [selectionId, setSelectionId] = useState<SelectionId>(null);

  const doc = history.current;
  const setDoc = history.set;
  const pushDoc = history.push;
  const commit = history.commit;

  const isDirty = useMemo(
    () => savedSnapshot !== doc && JSON.stringify(savedSnapshot) !== JSON.stringify(doc),
    [savedSnapshot, doc],
  );

  // Apply a mutation function to the doc with `apply`, then push to history.
  const transact = useCallback(
    (apply: (d: MasterLayoutDocument) => MasterLayoutDocument) => {
      pushDoc(apply(doc));
    },
    [doc, pushDoc],
  );

  // Apply during interactive drag — `set` only (no history push). Caller
  // calls `commitInteractive` on dragend to push the final state.
  const transactInteractive = useCallback(
    (apply: (d: MasterLayoutDocument) => MasterLayoutDocument) => {
      setDoc(apply(doc));
    },
    [doc, setDoc],
  );

  const addElement = useCallback(
    (el: LayoutElement) => transact((d) => ({ ...d, elements: [...d.elements, el] })),
    [transact],
  );

  const updateElement = useCallback(
    (id: string, partial: Partial<LayoutElement>) =>
      transact((d) => ({
        ...d,
        elements: d.elements.map((e) =>
          e.id === id ? ({ ...e, ...partial } as LayoutElement) : e,
        ),
      })),
    [transact],
  );

  const updateElementInteractive = useCallback(
    (id: string, partial: Partial<LayoutElement>) =>
      transactInteractive((d) => ({
        ...d,
        elements: d.elements.map((e) =>
          e.id === id ? ({ ...e, ...partial } as LayoutElement) : e,
        ),
      })),
    [transactInteractive],
  );

  const removeElement = useCallback(
    (id: string) => transact((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== id) })),
    [transact],
  );

  const addSlot = useCallback(
    (slot: LayoutSlot) => transact((d) => ({ ...d, slots: [...d.slots, slot] })),
    [transact],
  );

  const updateSlot = useCallback(
    (id: string, partial: Partial<LayoutSlot>) =>
      transact((d) => ({
        ...d,
        slots: d.slots.map((s) => (s.id === id ? ({ ...s, ...partial } as LayoutSlot) : s)),
      })),
    [transact],
  );

  const updateSlotInteractive = useCallback(
    (id: string, partial: Partial<LayoutSlot>) =>
      transactInteractive((d) => ({
        ...d,
        slots: d.slots.map((s) => (s.id === id ? ({ ...s, ...partial } as LayoutSlot) : s)),
      })),
    [transactInteractive],
  );

  const removeSlot = useCallback(
    (id: string) => transact((d) => ({ ...d, slots: d.slots.filter((s) => s.id !== id) })),
    [transact],
  );

  const updateBackground = useCallback(
    (background: LayoutBackground) => transact((d) => ({ ...d, background })),
    [transact],
  );

  const markSaved = useCallback(() => setSavedSnapshot(doc), [doc]);

  return {
    doc,
    selectionId,
    setSelection: setSelectionId,
    addElement,
    updateElement,
    updateElementInteractive,
    removeElement,
    addSlot,
    updateSlot,
    updateSlotInteractive,
    removeSlot,
    updateBackground,
    commitInteractive: commit,
    undo: history.undo,
    redo: history.redo,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    isDirty,
    markSaved,
  };
}
