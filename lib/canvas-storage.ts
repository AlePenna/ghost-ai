import "server-only";

import { del, get, put } from "@vercel/blob";

import { parseCanvasSnapshot, type CanvasSnapshot } from "@/lib/canvas-snapshot";
import { prisma } from "@/lib/prisma";

// The Blob store is private: canvas JSON is only readable through the API
// route, which checks project access first.
const BLOB_ACCESS = "private";

function canvasPathname(projectId: string) {
  return `canvas/${encodeURIComponent(projectId)}.json`;
}

/**
 * Uploads the snapshot to Vercel Blob (one fixed path per project, overwritten
 * on each save) and records the blob URL on the project.
 */
export async function saveProjectCanvas(
  projectId: string,
  snapshot: CanvasSnapshot,
): Promise<void> {
  const blob = await put(canvasPathname(projectId), JSON.stringify(snapshot), {
    access: BLOB_ACCESS,
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    // The path is reused, so a cached copy would serve stale canvases.
    cacheControlMaxAge: 60,
  });

  const { count } = await prisma.project.updateMany({
    where: { id: projectId },
    data: { canvasJsonPath: blob.url },
  });
  if (count === 0) {
    // The project was deleted while this save ran: don't leave its blob behind.
    await del(blob.url);
    throw new Error("Project no longer exists");
  }
}

/**
 * Removes the project's canvas blob: the recorded URL plus the fixed path
 * (covers a blob written but never recorded). Missing blobs are not an error.
 */
export async function deleteProjectCanvas(
  projectId: string,
  canvasJsonPath: string | null,
): Promise<void> {
  const targets = new Set([canvasPathname(projectId)]);
  if (canvasJsonPath) targets.add(canvasJsonPath);
  await del([...targets]);
}

/**
 * The project's saved snapshot, or null if it has none (no URL recorded, or
 * the blob is gone). Throws on unreadable or invalid blob content.
 */
export async function loadProjectCanvas(
  projectId: string,
): Promise<CanvasSnapshot | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { canvasJsonPath: true },
  });
  if (!project?.canvasJsonPath) return null;

  // Read from origin: the CDN may still hold a copy from before the last save.
  const result = await get(project.canvasJsonPath, {
    access: BLOB_ACCESS,
    useCache: false,
  });
  if (!result || result.statusCode !== 200) return null;

  const json: unknown = await new Response(result.stream).json();
  const snapshot = parseCanvasSnapshot(json);
  if (!snapshot) throw new Error("Saved canvas has an invalid format");
  return snapshot;
}
