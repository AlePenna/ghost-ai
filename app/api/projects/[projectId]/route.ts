import { auth } from "@clerk/nextjs/server";

import { deleteProjectCanvas } from "@/lib/canvas-storage";
import { deleteProjectRoom } from "@/lib/liveblocks";
import { prisma } from "@/lib/prisma";

/** Resolves to the owner's user ID, or an error response. */
async function authorize(projectId: string) {
  const { userId } = await auth();
  if (!userId) {
    return {
      error: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { ownerId: true },
  });
  if (!project) {
    return { error: Response.json({ error: "Not found" }, { status: 404 }) };
  }
  if (project.ownerId !== userId) {
    return { error: Response.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { error: null, ownerId: userId };
}

/** Prisma's "record to update/delete not found". */
function isNotFound(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "P2025";
}

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/projects/[projectId]">,
) {
  const { projectId } = await ctx.params;
  const { error, ownerId } = await authorize(projectId);
  if (error) return error;

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    // handled below
  }

  const rawName =
    body && typeof body === "object" && "name" in body
      ? (body as { name: unknown }).name
      : undefined;
  if (typeof rawName !== "string" || !rawName.trim()) {
    return Response.json({ error: "Name is required" }, { status: 400 });
  }

  // Owner in the predicate: if the project was deleted and its ID reused by
  // another user since `authorize`, this matches nothing.
  try {
    const project = await prisma.project.update({
      where: { id: projectId, ownerId },
      data: { name: rawName.trim() },
    });
    return Response.json({ project });
  } catch (e) {
    if (isNotFound(e)) return notFound();
    throw e;
  }
}

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/projects/[projectId]">,
) {
  const { projectId } = await ctx.params;
  const { error, ownerId } = await authorize(projectId);
  if (error) return error;

  let canvasJsonPath: string | null;
  try {
    ({ canvasJsonPath } = await prisma.project.delete({
      where: { id: projectId, ownerId },
      select: { canvasJsonPath: true },
    }));
  } catch (e) {
    if (isNotFound(e)) return notFound();
    throw e;
  }

  // After the row is gone, so a failed external call never leaves a project
  // without its canvas. The project is deleted either way; leftovers are only
  // logged (a new project reusing this ID clears a stale room on creation).
  const cleanup = await Promise.allSettled([
    deleteProjectCanvas(projectId, canvasJsonPath),
    deleteProjectRoom(projectId),
  ]);
  for (const result of cleanup) {
    if (result.status === "rejected") {
      console.error("Failed to clean up deleted project", result.reason);
    }
  }

  return Response.json({ success: true });
}
