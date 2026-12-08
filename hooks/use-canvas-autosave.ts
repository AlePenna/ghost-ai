"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { putCanvas } from "@/lib/canvas-client";
import { toCanvasSnapshot, type CanvasSnapshot } from "@/lib/canvas-snapshot";
import type { CanvasEdge, CanvasNode } from "@/types/canvas";

/** Quiet period after the last change before a save is sent. */
export const AUTOSAVE_DEBOUNCE_MS = 1500;

/**
 * `idle`: nothing saved this session yet. `saving`: changes are pending or a
 * request is in flight. `saved`: the last change is persisted. `error`: the
 * last save failed (the next change or a manual save retries).
 */
export type CanvasSaveStatus = "idle" | "saving" | "saved" | "error";

interface CanvasAutosaveOptions {
  projectId: string;
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  /** False until the saved canvas has been loaded (or the load was skipped). */
  enabled: boolean;
}

interface CanvasAutosave {
  status: CanvasSaveStatus;
  /**
   * Manual save: sends the current canvas right away, even when it matches
   * the last save. Resolves to whether the save succeeded.
   */
  saveNow: () => Promise<boolean>;
  /** Records `snapshot` as already persisted (e.g. just loaded from it). */
  markSaved: (snapshot: CanvasSnapshot) => void;
}

/** Null when the canvas can't be saved (see `toCanvasSnapshot`). */
function serialize(
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
): string | null {
  const snapshot = toCanvasSnapshot(nodes, edges);
  return snapshot ? JSON.stringify(snapshot) : null;
}

/**
 * Watches the canvas and saves its durable form through the canvas API,
 * debounced. Only persisted fields are compared, so selection, dragging
 * highlights and other per-viewer changes never trigger a save.
 */
export function useCanvasAutosave({
  projectId,
  nodes,
  edges,
  enabled,
}: CanvasAutosaveOptions): CanvasAutosave {
  const json = useMemo(() => serialize(nodes, edges), [nodes, edges]);
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const [request, setRequest] = useState<"idle" | "saving" | "error">("idle");

  const latestRef = useRef(json);
  /** When `latestRef` last changed: the capture time sent with saves. */
  const latestAtRef = useRef(0);
  const savedRef = useRef<string | null>(null);
  /** Capture time of `savedRef`, so a late older result can't regress it. */
  const savedAtRef = useRef(0);
  const enabledRef = useRef(enabled);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  /** A manual save is waiting: send even if nothing changed. */
  const forceRef = useRef(false);
  /** The running save loop, shared by callers that arrive meanwhile. */
  const runRef = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    latestRef.current = json;
    latestAtRef.current = Date.now();
  }, [json]);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  /** Records `body` (captured at `capturedAt`) as persisted, unless newer is. */
  const commitSaved = useCallback((body: string, capturedAt: number) => {
    if (capturedAt < savedAtRef.current) return;
    savedRef.current = body;
    savedAtRef.current = capturedAt;
    setSavedJson(body);
  }, []);

  const markSaved = useCallback((snapshot: CanvasSnapshot) => {
    const snapshotJson = serialize(snapshot.nodes, snapshot.edges);
    if (snapshotJson === null) return;
    savedRef.current = snapshotJson;
    setSavedJson(snapshotJson);
  }, []);

  /**
   * Saves the latest canvas. Autosave (`force` false) skips unchanged
   * content; a manual save (`force` true) always sends it. One request at a
   * time: a save asked for meanwhile runs right after, and its caller gets
   * the result of the whole run.
   */
  const save = useCallback(
    (force: boolean): Promise<boolean> => {
      if (force) forceRef.current = true;
      if (inFlightRef.current && runRef.current) {
        queuedRef.current = true;
        return runRef.current;
      }
      inFlightRef.current = true;
      const run = (async () => {
        try {
          do {
            queuedRef.current = false;
            const body = latestRef.current;
            const capturedAt = latestAtRef.current;
            const isForced = forceRef.current;
            forceRef.current = false;
            // Unsaveable canvas: keep the stored one rather than replace it.
            if (body === null) {
              setRequest("error");
              return false;
            }
            if (!isForced && body === savedRef.current) {
              setRequest("idle");
              continue;
            }
            setRequest("saving");
            try {
              await putCanvas(projectId, body, capturedAt);
              commitSaved(body, capturedAt);
              setRequest("idle");
            } catch {
              setRequest("error");
              return false;
            }
          } while (queuedRef.current);
          return true;
        } finally {
          inFlightRef.current = false;
          queuedRef.current = false;
          forceRef.current = false;
          runRef.current = null;
        }
      })();
      // Only kept while the run is still going (it may finish synchronously).
      if (inFlightRef.current) runRef.current = run;
      return run;
    },
    [projectId, commitSaved],
  );

  // Debounce: every change restarts the timer.
  useEffect(() => {
    if (!enabled || json === null) return;
    if (json === savedRef.current) {
      // Back to what is stored (e.g. undo after a failed save): nothing to
      // retry, so the earlier failure no longer applies.
      setRequest((current) => (current === "error" ? "idle" : current));
      return;
    }
    const timer = window.setTimeout(
      () => void save(false),
      AUTOSAVE_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [json, enabled, save]);

  // Leaving the page or the workspace: send whatever is still pending.
  useEffect(() => {
    const flushOnExit = () => {
      const body = latestRef.current;
      const capturedAt = latestAtRef.current;
      if (!enabledRef.current || body === null || body === savedRef.current) {
        return;
      }
      // Mark it sent so a second exit event doesn't resend it. A save loop
      // PUT may still be in flight; the server keeps the newer capture, and
      // `commitSaved` ignores that older result if it lands after this one.
      const previous = savedRef.current;
      const previousAt = savedAtRef.current;
      savedRef.current = body;
      savedAtRef.current = capturedAt;
      putCanvas(projectId, body, capturedAt, { onExit: true }).then(
        () => setSavedJson(body),
        () => {
          // Failed: the page may come back (bfcache), so retry later.
          if (savedRef.current !== body) return;
          savedRef.current = previous;
          savedAtRef.current = previousAt;
        },
      );
    };
    window.addEventListener("pagehide", flushOnExit);
    return () => {
      window.removeEventListener("pagehide", flushOnExit);
      flushOnExit();
    };
  }, [projectId]);

  const saveNow = useCallback(() => save(true), [save]);

  const isDirty = enabled && json !== savedJson;
  const status: CanvasSaveStatus =
    request === "error" || (enabled && json === null)
      ? "error"
      : request === "saving" || isDirty
        ? "saving"
        : savedJson === null
          ? "idle"
          : "saved";

  return { status, saveNow, markSaved };
}
