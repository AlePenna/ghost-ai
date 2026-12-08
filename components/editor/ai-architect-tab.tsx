"use client";

import { Bot, SendHorizontal } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { aiButton } from "@/components/editor/editor-styles";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const STARTER_PROMPTS = [
  "Design an e-commerce backend",
  "Create a chat app architecture",
  "Build a CI/CD pipeline",
] as const;

const INPUT_MAX_HEIGHT = 160;

/**
 * Chat surface for the AI Architect. UI only: sent messages are kept in local
 * state; no assistant replies or generation are wired up yet.
 */
export function AiArchitectTab() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Grow with content between the CSS min height and INPUT_MAX_HEIGHT.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, INPUT_MAX_HEIGHT)}px`;
  }, [draft]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages]);

  const send = () => {
    const content = draft.trim();
    if (!content) return;
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content },
    ]);
    setDraft("");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  const applyStarter = (prompt: string) => {
    setDraft(prompt);
    inputRef.current?.focus();
  };

  return (
    <>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-ai/15 text-ai-text">
              <Bot className="h-8 w-8" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-copy-primary">
                Design with Ghost AI
              </h3>
              <p className="mt-1 text-xs leading-5 text-copy-muted">
                Describe a system and the AI Architect will sketch its
                architecture on the canvas.
              </p>
            </div>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => applyStarter(prompt)}
                  className="rounded-full border border-surface-border bg-subtle px-3 py-1.5 text-xs text-ai-text transition-colors outline-none hover:border-ai/50 focus-visible:ring-2 focus-visible:ring-ai/50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.map((message) => (
              <li
                key={message.id}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-5 break-words whitespace-pre-wrap",
                  message.role === "user"
                    ? "self-end border-2 border-brand/50 bg-accent-dim text-copy-primary"
                    : "self-start border border-surface-border bg-elevated text-ai-text",
                )}
              >
                {message.content}
              </li>
            ))}
          </ol>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-surface-border p-3"
      >
        <div className="relative">
          <Textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="Describe your architecture…"
            aria-label="Message the AI Architect"
            className="min-h-[72px] resize-none overflow-y-auto rounded-xl border-surface-border bg-surface pr-12 text-copy-primary field-sizing-fixed placeholder:text-copy-faint focus-visible:border-ai/60 focus-visible:ring-ai/30 dark:bg-surface"
          />
          <Button
            type="submit"
            size="icon-sm"
            disabled={!draft.trim()}
            aria-label="Send message"
            className={cn("absolute right-2 bottom-2", aiButton)}
          >
            <SendHorizontal />
          </Button>
        </div>
        <p className="mt-1.5 text-[11px] text-copy-faint">
          Enter to send · Shift+Enter for a new line
        </p>
      </form>
    </>
  );
}
