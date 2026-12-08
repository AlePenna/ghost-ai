"use client";

import { UserButton } from "@clerk/nextjs";
import {
  Check,
  LayoutTemplate,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Save,
  Share2,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { useEffect, useState, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { brandButton, brandGhostButton } from "@/components/editor/editor-styles";
import type { CanvasSaveStatus } from "@/hooks/use-canvas-autosave";
import { useIsHydrated } from "@/hooks/use-is-hydrated";
import { cn } from "@/lib/utils";

interface EditorNavbarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  /** Workspace only: project name plus share and AI sidebar actions. */
  projectName?: string;
  isAiSidebarOpen?: boolean;
  onToggleAiSidebar?: () => void;
  /** Ref to the AI toggle, so the sidebar can return focus to it. */
  aiToggleRef?: Ref<HTMLButtonElement>;
  onShare?: () => void;
  /** Opens the starter templates modal. */
  onOpenTemplates?: () => void;
  /** Canvas save state for the Save button (workspace only). */
  saveStatus?: CanvasSaveStatus;
  /**
   * Saves now and resolves to whether it worked; undefined while no canvas
   * is mounted (button disabled).
   */
  onSave?: () => Promise<boolean>;
  /**
   * Workspace only: when set, the Save button is shown and the UserButton is
   * hidden (it lives in the canvas presence group instead, so the current
   * user isn't shown twice). Editor home leaves it unset.
   */
  isWorkspace?: boolean;
}

export function EditorNavbar({
  isSidebarOpen,
  onToggleSidebar,
  projectName,
  isAiSidebarOpen = false,
  onToggleAiSidebar,
  aiToggleRef,
  onShare,
  onOpenTemplates,
  saveStatus = "idle",
  onSave,
  isWorkspace = false,
}: EditorNavbarProps) {
  const ToggleIcon = isSidebarOpen ? PanelLeftClose : PanelLeftOpen;
  const isHydrated = useIsHydrated();

  return (
    <header className="relative z-40 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-background px-3">
      <div className="flex min-w-0 items-center justify-start">
        <Button
          variant="ghost"
          size="icon"
          className={brandGhostButton}
          onClick={onToggleSidebar}
          aria-label={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
          aria-expanded={isSidebarOpen}
        >
          <ToggleIcon className="h-5 w-5" />
        </Button>
        {projectName ? (
          <div className="ml-2 flex min-w-0 flex-col leading-tight">
            <h1 className="truncate text-sm font-medium text-foreground">
              {projectName}
            </h1>
            <span className="text-xs text-muted-foreground">Workspace</span>
          </div>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center justify-center" />
      <div className="flex items-center justify-end gap-2">
        {onToggleAiSidebar ? (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenTemplates}
              aria-label="Starter templates"
            >
              <LayoutTemplate className="h-4 w-4" />
              <span className="hidden sm:inline">Templates</span>
            </Button>
            {isWorkspace ? (
              <SaveButton status={saveStatus} onSave={onSave} />
            ) : null}
            <Button variant="outline" size="sm" onClick={onShare}>
              <Share2 className="h-4 w-4" />
              Share
            </Button>
            <Button
              ref={aiToggleRef}
              size="sm"
              className={cn("hidden md:inline-flex", brandButton)}
              onClick={onToggleAiSidebar}
              aria-label={
                isAiSidebarOpen ? "Close AI sidebar" : "Open AI sidebar"
              }
              aria-expanded={isAiSidebarOpen}
            >
              <Sparkles className="h-4 w-4" />
              AI
            </Button>
          </>
        ) : null}
        {!isWorkspace ? (
          // Fixed-size slot: avoids layout shift while the Clerk button mounts.
          <div className="flex h-7 w-7 items-center justify-center">
            {isHydrated ? <UserButton /> : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/** How long "Saved" or "Error" stays on the button before it reads "Save". */
const SAVE_FEEDBACK_MS = 2000;

type SaveButtonState = "save" | "saving" | "saved" | "error";

const SAVE_STATES: Record<
  SaveButtonState,
  { icon: LucideIcon; label: string; title: string }
> = {
  save: { icon: Save, label: "Save", title: "Save canvas" },
  saving: { icon: Loader2, label: "Saving…", title: "Saving changes" },
  saved: { icon: Check, label: "Saved", title: "All changes saved" },
  error: {
    icon: TriangleAlert,
    label: "Error",
    title: "Couldn't save or load the canvas. Click to try again.",
  },
};

interface SaveFeedback {
  kind: "saved" | "error";
}

/**
 * Save button. Clicking saves through the autosave hook's save function and
 * shows "Saving…", then "Saved" or "Error" briefly, then "Save" again.
 * Autosaves show the same feedback when they finish.
 */
function SaveButton({
  status,
  onSave,
}: {
  status: CanvasSaveStatus;
  onSave?: () => Promise<boolean>;
}) {
  const [isManualSaving, setIsManualSaving] = useState(false);
  // A new object each time, so repeated results restart the timer. An error
  // already present on mount (e.g. a failed load) shows too.
  const [feedback, setFeedback] = useState<SaveFeedback | null>(() =>
    status === "error" ? { kind: "error" } : null,
  );

  // Autosave results (adjusted during render): any entry into `error` shows
  // it, including a failed load that never went through `saving`; `saved`
  // flashes only when a save settles.
  const [prevStatus, setPrevStatus] = useState(status);
  if (status !== prevStatus) {
    setPrevStatus(status);
    if (status === "error") {
      setFeedback({ kind: "error" });
    } else if (prevStatus === "saving" && status === "saved") {
      setFeedback({ kind: "saved" });
    }
  }

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), SAVE_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function handleClick() {
    if (!onSave || isManualSaving) return;
    setIsManualSaving(true);
    setFeedback(null);
    let ok = false;
    try {
      ok = await onSave();
    } finally {
      setIsManualSaving(false);
      setFeedback({ kind: ok ? "saved" : "error" });
    }
  }

  // Autosave's "saving" (pending or in flight) shows too, but never blocks
  // a click: a manual save just goes out now.
  const state: SaveButtonState =
    isManualSaving || status === "saving" ? "saving" : (feedback?.kind ?? "save");
  const { icon: Icon, label, title } = SAVE_STATES[state];

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void handleClick()}
      disabled={!onSave || isManualSaving}
      title={title}
      aria-label={title}
      className={cn(state === "error" && "text-destructive")}
    >
      <Icon
        className={cn("h-4 w-4", state === "saving" && "animate-spin")}
        aria-hidden
      />
      <span className="hidden sm:inline" aria-live="polite">
        {label}
      </span>
    </Button>
  );
}
