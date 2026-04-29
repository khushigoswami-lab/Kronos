"use client";

import { useCallback, useRef, useState } from "react";

// 50-deep history stack per the plan. Stores snapshots of the document.
// Generic so it can wrap any state shape (right now MasterLayoutDocument,
// but the same hook would serve a future asset-library editor or per-slide
// override editor).

const MAX_HISTORY = 50;

export type UndoRedoState<T> = {
  current: T;
  push: (next: T) => void;          // push a new state, advancing history
  set: (next: T) => void;            // replace current without pushing (for in-flight drag updates)
  commit: () => void;                // commit the current state to history (after a drag)
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

export function useUndoRedo<T>(initial: T): UndoRedoState<T> {
  // We store both committed history and the current uncommitted value.
  // `committedHistory[committedIndex]` is the most recent committed state.
  // `current` may differ from it during a drag.
  const [committedHistory, setCommittedHistory] = useState<T[]>([initial]);
  const [committedIndex, setCommittedIndex] = useState(0);
  const [current, setCurrent] = useState<T>(initial);
  const dirtyRef = useRef(false);

  const push = useCallback(
    (next: T) => {
      setCommittedHistory((hist) => {
        const truncated = hist.slice(0, committedIndex + 1);
        const appended = [...truncated, next];
        if (appended.length > MAX_HISTORY) {
          appended.shift();
          return appended;
        }
        return appended;
      });
      setCommittedIndex((i) => Math.min(i + 1, MAX_HISTORY - 1));
      setCurrent(next);
      dirtyRef.current = false;
    },
    [committedIndex],
  );

  const set = useCallback((next: T) => {
    setCurrent(next);
    dirtyRef.current = true;
  }, []);

  const commit = useCallback(() => {
    if (!dirtyRef.current) return;
    push(current);
  }, [current, push]);

  const undo = useCallback(() => {
    setCommittedIndex((i) => {
      if (i <= 0) return i;
      const next = i - 1;
      setCurrent(committedHistory[next]);
      dirtyRef.current = false;
      return next;
    });
  }, [committedHistory]);

  const redo = useCallback(() => {
    setCommittedIndex((i) => {
      if (i >= committedHistory.length - 1) return i;
      const next = i + 1;
      setCurrent(committedHistory[next]);
      dirtyRef.current = false;
      return next;
    });
  }, [committedHistory]);

  return {
    current,
    push,
    set,
    commit,
    undo,
    redo,
    canUndo: committedIndex > 0,
    canRedo: committedIndex < committedHistory.length - 1,
  };
}
