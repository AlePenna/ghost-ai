import { Download, FileText, Sparkles } from "lucide-react";

import { aiButton } from "@/components/editor/editor-styles";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DEMO_SPEC = {
  title: "E-commerce Backend Spec",
  snippet:
    "API gateway routing to catalog, cart and order services, with Postgres for orders and Redis for sessions.",
  updated: "Demo spec",
};

/**
 * Specs list for the workspace. Static for now: the generate button and the
 * demo card are placeholders until spec generation exists.
 */
export function AiSpecsTab() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      <Button className={cn("h-9 w-full rounded-xl", aiButton)}>
        <Sparkles />
        Generate Spec
      </Button>

      <article className="rounded-2xl border border-surface-border bg-elevated p-4">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-ai/15 text-ai-text">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-medium text-copy-primary">
              {DEMO_SPEC.title}
            </h3>
            <p className="text-xs text-copy-faint">{DEMO_SPEC.updated}</p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled
            aria-label="Download spec (unavailable)"
            className="text-copy-muted"
          >
            <Download />
          </Button>
        </div>
        <p className="mt-3 line-clamp-3 text-xs leading-5 text-copy-muted">
          {DEMO_SPEC.snippet}
        </p>
      </article>
    </div>
  );
}
