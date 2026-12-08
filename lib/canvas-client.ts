// Browser-side calls to `/api/projects/[projectId]/canvas`.

import { parseCanvasSnapshot, type CanvasSnapshot } from "@/lib/canvas-snapshot";

function canvasUrl(projectId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/canvas`;
}

/** Saved snapshot for the project, or null when it has never been saved. */
export async function fetchSavedCanvas(
  projectId: string,
): Promise<CanvasSnapshot | null> {
  const response = await fetch(canvasUrl(projectId), { cache: "no-store" });
  if (!response.ok) throw new Error(`Load failed (${response.status})`);
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("canvas" in body)) {
    throw new Error("Unexpected load response");
  }
  const { canvas } = body as { canvas: unknown };
  if (canvas === null) return null;
  const snapshot = parseCanvasSnapshot(canvas);
  if (!snapshot) throw new Error("Unexpected canvas format");
  return snapshot;
}

/** Keepalive requests (sent while the page unloads) are capped at 64KB. */
const KEEPALIVE_LIMIT = 60 * 1024;

/** Sends a serialized `CanvasSnapshot`. Throws when the save fails. */
export async function putCanvas(
  projectId: string,
  snapshotJson: string,
  options: { onExit?: boolean } = {},
): Promise<void> {
  const response = await fetch(canvasUrl(projectId), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: snapshotJson,
    keepalive: Boolean(options.onExit) && snapshotJson.length < KEEPALIVE_LIMIT,
  });
  if (!response.ok) throw new Error(`Save failed (${response.status})`);
}
