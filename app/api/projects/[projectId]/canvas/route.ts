import {
  MAX_SNAPSHOT_BYTES,
  parseCanvasSnapshot,
} from "@/lib/canvas-snapshot";
import { loadProjectCanvas, saveProjectCanvas } from "@/lib/canvas-storage";
import { getCurrentIdentity, getProjectIfAccessible } from "@/lib/project-access";

/**
 * Owners and collaborators can both read and write the canvas (it is the same
 * shared Liveblocks room). Missing and inaccessible projects both get 404.
 */
async function authorize(projectId: string) {
  const identity = await getCurrentIdentity();
  if (!identity) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const project = await getProjectIfAccessible(projectId, identity);
  if (!project) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return null;
}

/** `{ canvas }`: the saved snapshot, or null when nothing has been saved. */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/projects/[projectId]/canvas">,
) {
  const { projectId } = await ctx.params;
  const denied = await authorize(projectId);
  if (denied) return denied;

  try {
    const canvas = await loadProjectCanvas(projectId);
    return Response.json({ canvas });
  } catch (error) {
    console.error("Failed to load canvas", error);
    return Response.json({ error: "Failed to load canvas" }, { status: 502 });
  }
}

/** Body `{ nodes, edges }`. Responds `{ savedAt }` (ISO timestamp). */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/projects/[projectId]/canvas">,
) {
  const { projectId } = await ctx.params;
  const denied = await authorize(projectId);
  if (denied) return denied;

  const text = await request.text();
  if (text.length > MAX_SNAPSHOT_BYTES) {
    return Response.json({ error: "Canvas is too large" }, { status: 413 });
  }
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // handled below
  }
  const snapshot = parseCanvasSnapshot(body);
  if (!snapshot) {
    return Response.json({ error: "Invalid canvas" }, { status: 400 });
  }

  try {
    await saveProjectCanvas(projectId, snapshot);
  } catch (error) {
    console.error("Failed to save canvas", error);
    return Response.json({ error: "Failed to save canvas" }, { status: 502 });
  }

  return Response.json({ savedAt: new Date().toISOString() });
}
