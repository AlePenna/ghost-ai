"use client";

import { useAuth } from "@clerk/nextjs";
import { useOthers } from "@liveblocks/react/suspense";
import { useViewport } from "@xyflow/react";

/**
 * Other participants' pointers over the canvas. Cursors are broadcast in flow
 * coordinates, so each client maps them through its own viewport and they land
 * on the same spot of the diagram regardless of pan/zoom. Pointer and badge
 * keep a fixed screen size.
 */
export function LiveCursors() {
  const { userId } = useAuth();
  const others = useOthers();
  const { x, y, zoom } = useViewport();

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden
    >
      {others.map(({ connectionId, id, info, presence }) => {
        // Never draw the current user, including their other tabs.
        if (!presence.cursor || id === userId) return null;
        return (
          <Cursor
            key={connectionId}
            name={info.name}
            color={info.color}
            left={presence.cursor.x * zoom + x}
            top={presence.cursor.y * zoom + y}
          />
        );
      })}
    </div>
  );
}

interface CursorProps {
  name: string;
  color: string;
  left: number;
  top: number;
}

function Cursor({ name, color, left, top }: CursorProps) {
  return (
    <div
      className="absolute top-0 left-0"
      style={{ transform: `translate(${left}px, ${top}px)` }}
    >
      <svg
        width="16"
        height="18"
        viewBox="0 0 16 18"
        className="drop-shadow-sm"
      >
        <path
          d="M1 1 L1 15 L5 11.5 L8 17 L10.5 15.8 L7.6 10.4 L13 10 Z"
          fill={color}
          stroke="var(--bg-base)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="absolute top-4 left-3 max-w-40 truncate rounded-full px-2 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap text-(--bg-base) shadow-md"
        style={{ backgroundColor: color }}
      >
        {name}
      </span>
    </div>
  );
}
