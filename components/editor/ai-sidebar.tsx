"use client";

import { Bot, X } from "lucide-react";
import { useRef, type RefObject } from "react";

import { AiArchitectTab } from "@/components/editor/ai-architect-tab";
import { AiSpecsTab } from "@/components/editor/ai-specs-tab";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

interface AiSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  /** Receives focus when the panel closes with focus inside it. */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const tabTrigger =
  "h-full rounded-lg text-xs text-copy-muted hover:text-copy-primary dark:text-copy-muted dark:hover:text-copy-primary data-active:bg-ai/15 data-active:text-ai-text dark:data-active:border-transparent dark:data-active:bg-ai/15 dark:data-active:text-ai-text";

/**
 * Right-hand AI panel. Floats over the canvas (absolute, above it in z-order)
 * and slides fully off-screen when closed. Open state is owned by the parent.
 * Desktop only.
 */
export function AiSidebar({ isOpen, onClose, returnFocusRef }: AiSidebarProps) {
  const asideRef = useRef<HTMLElement>(null);

  // Closing makes the panel inert, which would drop focus to <body>. Only
  // move it when it was inside; a close from the navbar keeps its focus.
  function handleClose() {
    const hadFocus = asideRef.current?.contains(document.activeElement);
    onClose();
    if (hadFocus) returnFocusRef?.current?.focus();
  }

  return (
    <aside
      ref={asideRef}
      aria-label="AI Workspace"
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={cn(
        "absolute top-3 right-3 bottom-3 z-30 hidden w-80 flex-col overflow-hidden rounded-2xl border border-surface-border bg-base/95 shadow-2xl backdrop-blur-md md:flex",
        // `invisible` flips after the slide finishes, so the shadow can't peek.
        "transition-[translate,visibility] duration-200 ease-out",
        isOpen ? "translate-x-0" : "invisible translate-x-[calc(100%+2rem)]",
      )}
    >
      <header className="flex items-center gap-3 border-b border-surface-border px-4 py-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-ai/15 text-ai-text">
          <Bot className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium text-copy-primary">
            AI Workspace
          </h2>
          <p className="text-xs text-copy-muted">Collaborate with Ghost AI</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleClose}
          aria-label="Close AI sidebar"
          className="text-copy-muted hover:text-copy-primary"
        >
          <X />
        </Button>
      </header>

      <Tabs defaultValue="architect" className="min-h-0 flex-1 gap-0">
        <div className="px-4 pt-3">
          <TabsList className="h-9 w-full rounded-xl border border-surface-border bg-surface p-1">
            <TabsTrigger value="architect" className={tabTrigger}>
              AI Architect
            </TabsTrigger>
            <TabsTrigger value="specs" className={tabTrigger}>
              Specs
            </TabsTrigger>
          </TabsList>
        </div>
        {/* Kept mounted (hidden when inactive) so the draft and chat survive
            switching tabs. */}
        <TabsContent
          value="architect"
          keepMounted
          className="flex min-h-0 flex-col"
        >
          <AiArchitectTab />
        </TabsContent>
        <TabsContent value="specs" className="flex min-h-0 flex-col">
          <AiSpecsTab />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
