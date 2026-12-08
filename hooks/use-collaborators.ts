"use client";

import { useCallback, useEffect, useState } from "react";

export interface Collaborator {
  email: string;
  name: string | null;
  imageUrl: string | null;
}

export type CollaboratorRole = "owner" | "collaborator";

interface CollaboratorsResponse {
  role: CollaboratorRole;
  collaborators: Collaborator[];
  error?: string;
}

interface Collaborators {
  /** The viewer's role on the project, or null until the first load. */
  role: CollaboratorRole | null;
  collaborators: Collaborator[];
  error: string | null;
  setError: (error: string | null) => void;
  isLoading: boolean;
  /** A mutation (invite or remove) is in flight. */
  isBusy: boolean;
  /** Resolves to whether the invite succeeded. */
  invite: (email: string) => Promise<boolean>;
  /** Resolves to whether the removal succeeded. */
  remove: (email: string) => Promise<boolean>;
}

/**
 * Loads the project's collaborators each time `open` turns true, and invites
 * or removes them through the collaborators API.
 */
export function useCollaborators(
  projectId: string,
  open: boolean,
): Collaborators {
  const endpoint = `/api/projects/${projectId}/collaborators`;
  const [role, setRole] = useState<CollaboratorRole | null>(null);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  // Reset request state on every open, however the dialog was opened.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setIsLoading(true);
      setError(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(endpoint)
      .then(async (res) => {
        const data = (await res.json()) as CollaboratorsResponse;
        if (!res.ok) throw new Error(data.error ?? "Failed to load");
        if (cancelled) return;
        setRole(data.role);
        setCollaborators(data.collaborators);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, endpoint]);

  const mutate = useCallback(
    async (method: "POST" | "DELETE", target: string) => {
      setIsBusy(true);
      setError(null);
      try {
        const res = await fetch(endpoint, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: target }),
        });
        const data = (await res.json()) as CollaboratorsResponse;
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        setCollaborators(data.collaborators);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Request failed");
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [endpoint],
  );

  const invite = useCallback(
    (email: string) => mutate("POST", email),
    [mutate],
  );
  const remove = useCallback(
    (email: string) => mutate("DELETE", email),
    [mutate],
  );

  return {
    role,
    collaborators,
    error,
    setError,
    isLoading,
    isBusy,
    invite,
    remove,
  };
}
