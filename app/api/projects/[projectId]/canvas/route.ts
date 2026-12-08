import { MAX_SNAPSHOT_BYTES, parseCanvasSnapshot } from "@/lib/canvas-snapshot";
import { loadProjectCanvas, saveProjectCanvas } from "@/lib/canvas-storage";
import {
  getCurrentIdentity,
  getProjectIfAccessible,
} from "@/lib/project-access";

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

/** Header with the client's capture time (ms since epoch) for ordering. */
const CAPTURED_AT_HEADER = "x-canvas-captured-at";

const tooLarge = () =>
  Response.json({ error: "Canvas is too large" }, { status: 413 });

/**
 * Body `{ nodes, edges }`, header `X-Canvas-Captured-At`. Responds
 * `{ savedAt, stale }`; `stale` means a newer canvas was already stored and
 * this one was dropped.
 */
export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/projects/[projectId]/canvas">,
) {
  const { projectId } = await ctx.params;
  const denied = await authorize(projectId);
  if (denied) return denied;

  // Reject a declared oversize body before reading it.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_SNAPSHOT_BYTES) {
    return tooLarge();
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_SNAPSHOT_BYTES) return tooLarge();

  const capturedAt = Number(request.headers.get(CAPTURED_AT_HEADER));
  if (!Number.isFinite(capturedAt) || capturedAt <= 0) {
    return Response.json({ error: "Missing capture time" }, { status: 400 });
  }

  let body: unknown = null;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    // handled below
  }
  const snapshot = parseCanvasSnapshot(body);
  if (!snapshot) {
    return Response.json({ error: "Invalid canvas" }, { status: 400 });
  }

  let result: "saved" | "stale";
  try {
    result = await saveProjectCanvas(projectId, snapshot, capturedAt);
  } catch (error) {
    console.error("Failed to save canvas", error);
    return Response.json({ error: "Failed to save canvas" }, { status: 502 });
  }

  return Response.json({
    savedAt: new Date().toISOString(),
    stale: result === "stale",
  });
}
