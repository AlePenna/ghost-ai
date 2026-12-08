"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import type { CanvasSaveStatus } from "@/hooks/use-canvas-autosave";

export interface CanvasSaveState {
  status: CanvasSaveStatus;
  /** Null while no canvas is mounted. Resolves to whether the save worked. */
  saveNow: (() => Promise<boolean>) | null;
}

const INITIAL_STATE: CanvasSaveState = { status: "idle", saveNow: null };

/**
 * Bridges the navbar's Save button (outside the Liveblocks room) and the
 * canvas (inside it): the canvas reports its save status and save action here.
 */
const CanvasSaveContext =
  createContext<Dispatch<SetStateAction<CanvasSaveState>> | null>(null);

export function CanvasSaveProvider({
  setState,
  children,
}: {
  setState: Dispatch<SetStateAction<CanvasSaveState>>;
  children: ReactNode;
}) {
  return (
    <CanvasSaveContext.Provider value={setState}>
      {children}
    </CanvasSaveContext.Provider>
  );
}

/** Owner side: the state shown by the Save button. */
export function useCanvasSaveState() {
  return useState<CanvasSaveState>(INITIAL_STATE);
}

/** Canvas side: publishes status and action while mounted. */
export function useReportCanvasSave(
  status: CanvasSaveStatus,
  saveNow: () => Promise<boolean>,
) {
  const setState = useContext(CanvasSaveContext);

  useEffect(() => {
    setState?.({ status, saveNow });
  }, [setState, status, saveNow]);

  useEffect(() => {
    if (!setState) return;
    return () => setState(INITIAL_STATE);
  }, [setState]);
}
