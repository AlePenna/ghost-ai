// Persisted canvas format, shared by the autosave hook (client) and the canvas
// API route (server). Only durable fields are kept: selection, drag state and
// React Flow measurements are per-viewer and never saved.

import {
  CANVAS_EDGE_DEFAULTS,
  CANVAS_NODE_TYPE,
  DEFAULT_NODE_COLOR,
  NODE_COLORS,
  isNodeShape,
  type CanvasEdge,
  type CanvasNode,
  type NodeColor,
} from "@/types/canvas";

export interface CanvasSnapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

/** Upper bounds that keep a single save request reasonable. */
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const MAX_NODES = 5000;
const MAX_EDGES = 10000;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Matches a stored color to a palette entry; unknown colors fall back. */
function toNodeColor(value: unknown): NodeColor {
  if (!isRecord(value)) return DEFAULT_NODE_COLOR;
  return (
    NODE_COLORS.find((c) => c.fill === value.fill && c.text === value.text) ??
    DEFAULT_NODE_COLOR
  );
}

function toNode(value: unknown): CanvasNode | null {
  if (!isRecord(value) || !isNonEmptyString(value.id)) return null;
  const { position, data } = value;
  if (!isRecord(position) || !isFiniteNumber(position.x)) return null;
  if (!isFiniteNumber(position.y)) return null;
  if (!isRecord(data) || !isNodeShape(data.shape)) return null;

  const node: CanvasNode = {
    id: value.id,
    type: CANVAS_NODE_TYPE,
    position: { x: position.x, y: position.y },
    data: {
      label: typeof data.label === "string" ? data.label : "",
      color: toNodeColor(data.color),
      shape: data.shape,
    },
  };
  if (isFiniteNumber(value.width) && value.width > 0) node.width = value.width;
  if (isFiniteNumber(value.height) && value.height > 0) {
    node.height = value.height;
  }
  return node;
}

function toHandle(value: unknown): string | null {
  return isNonEmptyString(value) ? value : null;
}

function toEdge(value: unknown): CanvasEdge | null {
  if (!isRecord(value) || !isNonEmptyString(value.id)) return null;
  if (!isNonEmptyString(value.source) || !isNonEmptyString(value.target)) {
    return null;
  }
  const label =
    isRecord(value.data) && typeof value.data.label === "string"
      ? value.data.label
      : "";

  return {
    // Type, stroke and arrow are constants: re-applied rather than trusted.
    ...structuredClone(CANVAS_EDGE_DEFAULTS),
    id: value.id,
    source: value.source,
    target: value.target,
    sourceHandle: toHandle(value.sourceHandle),
    targetHandle: toHandle(value.targetHandle),
    data: label ? { label } : {},
  };
}

/**
 * Validates untrusted input (request body or stored blob) and rebuilds it as a
 * snapshot with only known fields. Returns null when the shape is wrong;
 * individual malformed nodes/edges are dropped, as are edges whose endpoints
 * are missing.
 */
export function parseCanvasSnapshot(value: unknown): CanvasSnapshot | null {
  if (!isRecord(value)) return null;
  const { nodes, edges } = value;
  if (!Array.isArray(nodes) || !Array.isArray(edges)) return null;
  if (nodes.length > MAX_NODES || edges.length > MAX_EDGES) return null;

  const parsedNodes = nodes
    .map(toNode)
    .filter((node): node is CanvasNode => node !== null);
  const nodeIds = new Set(parsedNodes.map((node) => node.id));
  const parsedEdges = edges
    .map(toEdge)
    .filter(
      (edge): edge is CanvasEdge =>
        edge !== null && nodeIds.has(edge.source) && nodeIds.has(edge.target),
    );

  return { nodes: parsedNodes, edges: parsedEdges };
}

/**
 * Durable form of the live canvas: the same rebuild the server applies. Null
 * when the canvas can't be saved (e.g. over the node or edge limit), so
 * callers never mistake it for an empty canvas.
 */
export function toCanvasSnapshot(
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
): CanvasSnapshot | null {
  return parseCanvasSnapshot({ nodes, edges });
}

export function isCanvasEmpty(snapshot: CanvasSnapshot): boolean {
  return snapshot.nodes.length === 0 && snapshot.edges.length === 0;
}
