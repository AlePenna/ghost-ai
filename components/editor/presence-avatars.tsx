"use client";

import { UserButton, useAuth } from "@clerk/nextjs";
import { useOthers } from "@liveblocks/react";
import { useMemo, useState } from "react";

import { useIsHydrated } from "@/hooks/use-is-hydrated";
import { cn } from "@/lib/utils";

/** Collaborator avatars shown before the rest collapse into a +N chip. */
const MAX_VISIBLE_AVATARS = 5;

/** Same 28px size as the Clerk UserButton avatar, so the group lines up. */
const AVATAR_SIZE = "size-7";

const userButtonAppearance = {
  elements: { avatarBox: AVATAR_SIZE },
};

interface Collaborator {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

/**
 * Top-right canvas overlay: other participants in the room as a display-only
 * avatar stack, then the current user as the Clerk UserButton. Rendered inside
 * the Liveblocks room but outside the canvas suspense/error boundaries, so the
 * UserButton stays available while the canvas connects or fails.
 */
export function PresenceAvatars() {
  const { userId } = useAuth();
  const isHydrated = useIsHydrated();
  const others = useOthers();

  // One avatar per user: drop the current user (e.g. their other tabs) and
  // collapse a collaborator's multiple connections into one entry.
  const collaborators = useMemo(() => {
    const byId = new Map<string, Collaborator>();
    for (const other of others) {
      if (!other.id || other.id === userId || byId.has(other.id)) continue;
      byId.set(other.id, { id: other.id, ...other.info });
    }
    return [...byId.values()];
  }, [others, userId]);

  const visible = collaborators.slice(0, MAX_VISIBLE_AVATARS);
  const overflow = collaborators.length - visible.length;

  return (
    <div
      className={cn(
        "absolute top-3 z-20 flex items-center gap-2 rounded-full border border-surface-border bg-surface/90 p-1.5 shadow-lg backdrop-blur-md",
        // Clear the AI panel when it's open (inset set by EditorShell).
        "right-[calc(0.75rem+var(--canvas-inset-right,0px))]",
      )}
    >
      {collaborators.length > 0 ? (
        <>
          <ul
            className="flex items-center -space-x-2"
            aria-label={`${collaborators.length} other ${
              collaborators.length === 1 ? "participant" : "participants"
            } in this canvas`}
          >
            {visible.map((collaborator) => (
              <li key={collaborator.id}>
                <CollaboratorAvatar collaborator={collaborator} />
              </li>
            ))}
            {overflow > 0 ? (
              <li
                className={cn(
                  AVATAR_SIZE,
                  "flex items-center justify-center rounded-full bg-subtle text-[10px] font-medium text-copy-secondary ring-2 ring-surface-border-subtle",
                )}
                title={collaborators
                  .slice(MAX_VISIBLE_AVATARS)
                  .map((c) => c.name)
                  .join(", ")}
              >
                +{overflow}
              </li>
            ) : null}
          </ul>
          <div className="h-5 w-px bg-surface-border" aria-hidden />
        </>
      ) : null}
      {/* Fixed-size slot: avoids layout shift while the Clerk button mounts. */}
      <div className={cn(AVATAR_SIZE, "flex items-center justify-center")}>
        {isHydrated ? <UserButton appearance={userButtonAppearance} /> : null}
      </div>
    </div>
  );
}

/** Display-only avatar: profile photo, or initials on the user's color. */
function CollaboratorAvatar({ collaborator }: { collaborator: Collaborator }) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(collaborator.avatar) && !imageFailed;

  return (
    <div
      className={cn(
        AVATAR_SIZE,
        "flex items-center justify-center overflow-hidden rounded-full text-[10px] font-semibold text-(--bg-base) ring-2 ring-surface-border-subtle",
      )}
      style={{ backgroundColor: collaborator.color }}
      title={collaborator.name}
      aria-label={collaborator.name}
      role="img"
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={collaborator.avatar}
          alt=""
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
        />
      ) : (
        getInitials(collaborator.name)
      )}
    </div>
  );
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  // Whole code points, so an emoji or astral character isn't split in half.
  const first = [...parts[0]][0];
  const last = parts.length > 1 ? [...parts[parts.length - 1]][0] : "";
  return (first + last).toUpperCase();
}
