"use client";

import {
  useCanRedo,
  useCanUndo,
  useRedo,
  useRoom,
  useUndo,
  useUpdateMyPresence,
} from "@liveblocks/react/suspense";
import { useLiveblocksFlow } from "@liveblocks/react-flow";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  getConnectedEdges,
  useEdges,
  useNodes,
  useReactFlow,
  type DefaultEdgeOptions,
  type EdgeTypes,
  type NodeTypes,
  type XYPosition,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { CanvasControls } from "@/components/editor/canvas-controls";
import { CanvasEdge as CanvasEdgeRenderer } from "@/components/editor/canvas-edge";
import { CanvasNode as CanvasNodeRenderer } from "@/components/editor/canvas-node";
import { useReportCanvasSave } from "@/components/editor/canvas-save-context";
import { LiveCursors } from "@/components/editor/live-cursors";
import { ShapePanel } from "@/components/editor/shape-panel";
import type { CanvasTemplate } from "@/components/editor/starter-templates";
import { useRegisterTemplateImporter } from "@/components/editor/template-import-context";
import { useCanvasAutosave } from "@/hooks/use-canvas-autosave";
import {
  ZOOM_ANIMATION_MS,
  useKeyboardShortcuts,
} from "@/hooks/useKeyboardShortcuts";
import { fetchSavedCanvas } from "@/lib/canvas-client";
import { isCanvasEmpty } from "@/lib/canvas-snapshot";
import { SHAPE_DRAG_MIME, parseShapePayload } from "@/lib/shape-drag";
import {
  CANVAS_EDGE_DEFAULTS,
  CANVAS_EDGE_TYPE,
  CANVAS_NODE_TYPE,
  DEFAULT_NODE_COLOR,
  DEFAULT_SHAPE_SIZES,
  type CanvasEdge,
  type CanvasNode,
  type NodeShape,
  type NodeSize,
} from "@/types/canvas";

const nodeTypes: NodeTypes = { [CANVAS_NODE_TYPE]: CanvasNodeRenderer };
const edgeTypes: EdgeTypes = { [CANVAS_EDGE_TYPE]: CanvasEdgeRenderer };

/**
 * Merged into every new connection before `onConnect`, so edges are stored in
 * Liveblocks with the custom type, a light round-capped stroke and an arrow.
 */
const defaultEdgeOptions: DefaultEdgeOptions = CANVAS_EDGE_DEFAULTS;

const CENTER_ANCHOR: XYPosition = { x: 0.5, y: 0.5 };

/** True when the event comes from a field the user is typing in. */
function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

interface CollaborativeCanvasProps {
  /** Project (and Liveblocks room) ID, used to load and autosave the canvas. */
  projectId: string;
}

/**
 * `loading`: fetching the saved canvas for an empty room. `ready`: loaded, or
 * skipped because the room already had content. `error`: the load failed, so
 * autosave stays off to avoid overwriting the saved canvas with an empty one.
 */
type LoadState = "loading" | "ready" | "error";

/** React Flow canvas whose nodes and edges live in Liveblocks Storage. */
export function CollaborativeCanvas({ projectId }: CollaborativeCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasSurface projectId={projectId} />
    </ReactFlowProvider>
  );
}

function CanvasSurface({ projectId }: CollaborativeCanvasProps) {
  const { nodes, edges, onNodesChange, onEdgesChange, onConnect, onDelete } =
    useLiveblocksFlow<CanvasNode, CanvasEdge>({
      suspense: true,
      nodes: { initial: [] },
      edges: { initial: [] },
    });
  const reactFlow = useReactFlow<CanvasNode, CanvasEdge>();
  const { screenToFlowPosition, fitView, getNodes, getEdges } = reactFlow;
  const room = useRoom();
  const undo = useUndo();
  const redo = useRedo();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  useKeyboardShortcuts({ reactFlow, onUndo: undo, onRedo: redo });
  const updateMyPresence = useUpdateMyPresence();
  const surfaceRef = useRef<HTMLDivElement>(null);

  // Selection is local to this viewer; deletion itself goes through Storage.
  const flowNodes = useNodes<CanvasNode>();
  const flowEdges = useEdges<CanvasEdge>();
  const selectedNodes = useMemo(
    () => flowNodes.filter((node) => node.selected),
    [flowNodes],
  );
  const selectedEdges = useMemo(
    () => flowEdges.filter((edge) => edge.selected),
    [flowEdges],
  );

  /**
   * Delete/Backspace removes the selection through Liveblocks' `onDelete`
   * mutation (React Flow's own key deletion is off), so every client sees it.
   * Edges attached to deleted nodes go too, or they would dangle in Storage.
   */
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) return;
      // Only when focus is on the canvas or nowhere (e.g. after a pane
      // click), never from the navbar, sidebars or dialogs.
      const target = event.target;
      const fromCanvas =
        target === document.body ||
        (target instanceof Node && surfaceRef.current?.contains(target));
      if (!fromCanvas) return;
      if (selectedNodes.length === 0 && selectedEdges.length === 0) return;

      event.preventDefault();
      const edgeIds = new Set(selectedEdges.map((edge) => edge.id));
      const connectedEdges = getConnectedEdges(selectedNodes, flowEdges).filter(
        (edge) => !edgeIds.has(edge.id),
      );
      onDelete({
        nodes: selectedNodes,
        edges: [...selectedEdges, ...connectedEdges],
      });
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNodes, selectedEdges, flowEdges, onDelete]);

  // Storage is loaded (suspense), so this reflects the live room. A room with
  // nodes or edges is active collaboration: never load over it.
  const [loadState, setLoadState] = useState<LoadState>(() =>
    nodes.length > 0 || edges.length > 0 ? "ready" : "loading",
  );

  // Fit once on open when the room already has content. Not the `fitView`
  // prop: on an empty canvas React Flow keeps that fit queued until the first
  // node appears, so the first drop would zoom and pan the viewport.
  const hadContentOnMount = useRef(loadState === "ready");
  useEffect(() => {
    if (hadContentOnMount.current) void fitView();
  }, [fitView]);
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

    fetchSavedCanvas(projectId).then(
      (snapshot) => {
        if (cancelled) return;
        // Re-check: a collaborator may have drawn while the request ran.
        const roomIsEmpty = getNodes().length === 0 && getEdges().length === 0;
        if (roomIsEmpty) {
          if (snapshot && !isCanvasEmpty(snapshot)) {
            room.batch(() => {
              onNodesChange(
                snapshot.nodes.map((node) => ({ type: "add", item: node })),
              );
              onEdgesChange(
                snapshot.edges.map((edge) => ({ type: "add", item: edge })),
              );
            });
            // The load isn't a user edit: don't let undo remove it.
            room.history.clear();
            requestAnimationFrame(() => {
              void fitView({ duration: ZOOM_ANIMATION_MS });
            });
          }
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
  }, [
    loadState,
    projectId,
    room,
    getNodes,
    getEdges,
    onNodesChange,
    onEdgesChange,
    fitView,
    markSaved,
  ]);

  // After a failed load, a manual save is an explicit choice to keep what is
  // on screen, so it also turns autosave back on.
  const saveNow = useCallback(() => {
    setLoadState((state) => (state === "error" ? "ready" : state));
    return autosaveNow();
  }, [autosaveNow]);
  useReportCanvasSave(
    loadState === "error" ? "error" : autosave.status,
    saveNow,
  );

  /** Broadcasts the pointer in flow coordinates (Liveblocks throttles it). */
  const handleMouseMove = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      updateMyPresence({
        cursor: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      });
    },
    [screenToFlowPosition, updateMyPresence],
  );

  const handleMouseLeave = useCallback(() => {
    updateMyPresence({ cursor: null });
  }, [updateMyPresence]);

  /**
   * Adds a node of `shape` so that the point `anchor` (fractions of its size;
   * 0.5/0.5 is the center) sits at `point` (screen coordinates).
   * `screenToFlowPosition` accounts for the canvas rect, pan and zoom.
   */
  const addShape = useCallback(
    (
      shape: NodeShape,
      size: NodeSize,
      point: XYPosition,
      anchor: XYPosition = CENTER_ANCHOR,
    ) => {
      const position = screenToFlowPosition(point);
      const node: CanvasNode = {
        // Random UUIDs stay unique across collaborators adding nodes at once.
        id: `${shape}-${crypto.randomUUID()}`,
        type: CANVAS_NODE_TYPE,
        position: {
          x: position.x - size.width * anchor.x,
          y: position.y - size.height * anchor.y,
        },
        width: size.width,
        height: size.height,
        data: { label: "", color: DEFAULT_NODE_COLOR, shape },
      };
      onNodesChange([{ type: "add", item: node }]);
    },
    [onNodesChange, screenToFlowPosition],
  );

  /**
   * Replaces the whole canvas with `template` in one Liveblocks batch (a single
   * undo step): delete every current node and edge, then add the template's
   * through the same change handlers React Flow uses.
   */
  const importTemplate = useCallback(
    (template: CanvasTemplate) => {
      room.batch(() => {
        // Read the live store, not render-captured arrays, so nothing added
        // since the last render survives and the callback identity is stable.
        onDelete({ nodes: getNodes(), edges: getEdges() });
        onNodesChange(
          template.nodes.map((node) => ({
            type: "add",
            item: structuredClone(node),
          })),
        );
        onEdgesChange(
          template.edges.map((edge) => ({
            type: "add",
            item: structuredClone(edge),
          })),
        );
      });
      // Wait a frame so React Flow has the new nodes before fitting to them.
      requestAnimationFrame(() => {
        void fitView({ duration: ZOOM_ANIMATION_MS });
      });
    },
    [
      room,
      getNodes,
      getEdges,
      onDelete,
      onNodesChange,
      onEdgesChange,
      fitView,
    ],
  );
  useRegisterTemplateImporter(importTemplate);

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes(SHAPE_DRAG_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  /**
   * Drop: place the node where its drag ghost was, i.e. with the grab point
   * (the ghost's center) under the cursor.
   */
  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      const payload = parseShapePayload(
        event.dataTransfer.getData(SHAPE_DRAG_MIME),
      );
      if (!payload) return;
      event.preventDefault();
      addShape(
        payload.shape,
        payload.size,
        { x: event.clientX, y: event.clientY },
        payload.anchor,
      );
    },
    [addShape],
  );

  /** Click/keyboard: center the node in the visible canvas area. */
  const handleActivateShape = useCallback(
    (shape: NodeShape) => {
      const rect = surfaceRef.current?.getBoundingClientRect();
      if (!rect) return;
      addShape(shape, DEFAULT_SHAPE_SIZES[shape], {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
    },
    [addShape],
  );

  return (
    <div
      ref={surfaceRef}
      className="relative h-full w-full"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDelete={onDelete}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        connectionMode={ConnectionMode.Loose}
        // Deletion is handled above through Liveblocks, not React Flow keys.
        deleteKeyCode={null}
        colorMode="dark"
        className="bg-base!"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="var(--text-faint)"
          // React Flow's dark mode paints its own grey; match the page instead.
          bgColor="var(--bg-base)"
        />
        <MiniMap
          // Shift left of the AI panel when it's open (inset set by EditorShell).
          style={{ marginRight: "calc(15px + var(--canvas-inset-right, 0px))" }}
          pannable
          zoomable
          bgColor="var(--bg-surface)"
          maskColor="var(--accent-primary-dim)"
          nodeColor="var(--bg-subtle)"
        />
      </ReactFlow>
      <LiveCursors />
      <ShapePanel onActivateShape={handleActivateShape} />
      <CanvasControls
        reactFlow={reactFlow}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
    </div>
  );
}
