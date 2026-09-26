"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type HeaderToolbarContextValue = {
  slot: HTMLElement | null;
  setSlot: (el: HTMLElement | null) => void;
};

const HeaderToolbarContext = createContext<HeaderToolbarContextValue | null>(null);

export function HeaderToolbarProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ slot, setSlot }), [slot]);
  return (
    <HeaderToolbarContext.Provider value={value}>
      {children}
    </HeaderToolbarContext.Provider>
  );
}

export function useHeaderToolbarSlot() {
  const ctx = useContext(HeaderToolbarContext);
  if (!ctx) {
    throw new Error("useHeaderToolbarSlot must be used within HeaderToolbarProvider");
  }
  return ctx;
}

/** Portal page controls into the app Header toolbar slot. */
export function HeaderToolbar({ children }: { children: ReactNode }) {
  const { slot } = useHeaderToolbarSlot();
  if (!slot) return null;
  return createPortal(children, slot);
}
