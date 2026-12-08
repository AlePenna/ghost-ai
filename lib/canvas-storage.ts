import "server-only";

import { del, get, put, type PutBlobResult } from "@vercel/blob";

import {
  parseCanvasSnapshot,
  type CanvasSnapshot,
} from "@/lib/canvas-snapshot";
import { prisma } from "@/lib/prisma";

// The Blob store is private: canvas JSON is only readable through the API
// route, which checks project access first.
const BLOB_ACCESS = "private";

function canvasPathname(projectId: string) {
  return `canvas/${encodeURIComponent(projectId)}.json`;
}

/** Conditional-write attempts before giving up on a contended save. */
const MAX_SAVE_ATTEMPTS = 3;

/** `capturedAt` of the canvas currently stored, plus its ETag. */
async function readStoredVersion(
  pathname: string,
): Promise<{ etag: string; capturedAt: number } | null> {
  const result = await get(pathname, { access: BLOB_ACCESS, useCache: false });
  if (!result || result.statusCode !== 200) return null;
  const json: unknown = await new Response(result.stream)
    .json()
    .catch(() => null);
  const capturedAt =
    json && typeof json === "object" && "capturedAt" in json
      ? Number((json as { capturedAt: unknown }).capturedAt)
      : NaN;
  // Canvases saved before ordering existed count as oldest.
  return {
    etag: result.blob.etag,
    capturedAt: Number.isFinite(capturedAt) ? capturedAt : 0,
  };
}

/**
 * Uploads the snapshot to Vercel Blob (one fixed path per project) and
 * records the blob URL on the project.
 *
 * `capturedAt` is when the client took the snapshot. Requests can arrive out
 * of order (a delayed autosave, a page-exit save, another collaborator), so a
 * save older than the stored canvas is dropped and resolves to `"stale"`.
 * The check and the write are atomic: the write only lands if the blob still
 * has the ETag that was compared (`ifMatch`), and otherwise retries.
 */
export async function saveProjectCanvas(
  projectId: string,
  snapshot: CanvasSnapshot,
  capturedAt: number,
): Promise<"saved" | "stale"> {
  const pathname = canvasPathname(projectId);
  const body = JSON.stringify({ ...snapshot, capturedAt });

  let blob: PutBlobResult | null = null;
  for (let attempt = 1; !blob; attempt++) {
    const stored = await readStoredVersion(pathname);
    if (stored && stored.capturedAt > capturedAt) return "stale";
    try {
      blob = await put(pathname, body, {
        access: BLOB_ACCESS,
        contentType: "application/json",
        addRandomSuffix: false,
        // First write: fail if another save created the blob meanwhile.
        ...(stored ? { ifMatch: stored.etag } : { allowOverwrite: false }),
        // The path is reused, so a cached copy would serve stale canvases.
        cacheControlMaxAge: 60,
      });
    } catch (error) {
      // Another save landed between the read and the write: compare again.
      if (attempt >= MAX_SAVE_ATTEMPTS) throw error;
    }
  }

  const { count } = await prisma.project.updateMany({
    where: { id: projectId },
    data: { canvasJsonPath: blob.url },
  });
  if (count === 0) {
    // The project was deleted while this save ran: don't leave its blob behind.
    await del(blob.url);
    throw new Error("Project no longer exists");
  }
  return "saved";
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
