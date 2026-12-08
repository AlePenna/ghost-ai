"use client";

import { useCallback, useEffect, useState } from "react";

import {
  useCanvasAutosave,
  type CanvasSaveStatus,
} from "@/hooks/use-canvas-autosave";
import { fetchSavedCanvas } from "@/lib/canvas-client";
import { isCanvasEmpty, type CanvasSnapshot } from "@/lib/canvas-snapshot";
import type { CanvasEdge, CanvasNode } from "@/types/canvas";

/**
 * `loading`: fetching the saved canvas for an empty room. `ready`: loaded, or
 * skipped because the room already had content. `error`: the load failed, so
 * autosave stays off to avoid overwriting the saved canvas with an empty one.
 */
export type CanvasLoadState = "loading" | "ready" | "error";

interface CanvasPersistenceOptions {
  /** Project (and Liveblocks room) ID, used to load and autosave the canvas. */
  projectId: string;
  /** Live room content; non-empty on mount means the load is skipped. */
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  /**
   * Reads the live room when the load returns. A collaborator may have drawn
   * while the request ran, in which case the snapshot is not applied.
   * Should be a stable callback.
   */
  isRoomEmpty: () => boolean;
  /** Puts a non-empty saved snapshot into the room. Should be stable. */
  hydrate: (snapshot: CanvasSnapshot) => void;
  /** Fetches the saved snapshot. Defaults to the canvas API. */
  loadSnapshot?: (projectId: string) => Promise<CanvasSnapshot | null>;
}

interface CanvasPersistence {
  loadState: CanvasLoadState;
  /** Save status to show; `error` also while the initial load has failed. */
  status: CanvasSaveStatus;
  /**
   * Manual save. After a failed load it is an explicit choice to keep what
   * is on screen, so it also turns autosave back on.
   */
  saveNow: () => Promise<boolean>;
}

/**
 * Persistence lifecycle of a collaborative canvas: loads the saved snapshot
 * into an empty room, records it as the saved baseline, then autosaves.
 */
export function useCanvasPersistence({
  projectId,
  nodes,
  edges,
  isRoomEmpty,
  hydrate,
  loadSnapshot = fetchSavedCanvas,
}: CanvasPersistenceOptions): CanvasPersistence {
  // A room with nodes or edges is active collaboration: never load over it.
  const [loadState, setLoadState] = useState<CanvasLoadState>(() =>
    nodes.length > 0 || edges.length > 0 ? "ready" : "loading",
  );

  const autosave = useCanvasAutosave({
    projectId,
    nodes,
    edges,
    enabled: loadState === "ready",
  });
  const { markSaved, saveNow: autosaveNow } = autosave;

  useEffect(() => {
    if (loadState !== "loading") return;
    let cancelled = false;

    loadSnapshot(projectId).then(
      (snapshot) => {
        if (cancelled) return;
        if (isRoomEmpty()) {
          if (snapshot && !isCanvasEmpty(snapshot)) hydrate(snapshot);
          // Matches what is stored (or an empty canvas when nothing is), so
          // autosave only writes after a real change.
          markSaved(snapshot ?? { nodes: [], edges: [] });
        }
        setLoadState("ready");
      },
      () => {
        if (!cancelled) setLoadState("error");
      },
    );

    return () => {
      cancelled = true;
    };
  }, [loadState, projectId, loadSnapshot, isRoomEmpty, hydrate, markSaved]);

  const saveNow = useCallback(() => {
    setLoadState((state) => (state === "error" ? "ready" : state));
    return autosaveNow();
  }, [autosaveNow]);

  return {
    loadState,
    status: loadState === "error" ? "error" : autosave.status,
    saveNow,
  };
}
