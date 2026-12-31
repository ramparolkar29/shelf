"use client";

import { useEffect, useRef, useState } from "react";
import { CitationChip, CitationSource } from "@/components/citation-chip";
import MathText from "@/components/math-text";
import {
  askShelf,
  loadConversation,
  splitCitations,
  type Citation,
  type ChatMessage,
} from "@/lib/client/chat";

type Phase = "idle" | "sending" | "error";

export default function ChatPanel({
  workspaceId,
  conversationId,
  conversations,
  initialMessages,
  suggestions,
  documentTitles,
  onClose,
  onCitationFocus,
}: {
  workspaceId: string;
  conversationId: string | null;
  conversations: { id: string; title: string }[];
  initialMessages: ChatMessage[];
  suggestions: string[];
  documentTitles: Record<string, string>;
  onClose: () => void;
  onCitationFocus: (documentId: string) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [activeConversation, setActiveConversation] = useState<string | null>(conversationId);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [openCitation, setOpenCitation] = useState<{ key: string; citation: Citation } | null>(
    null,
  );

  const lastQuestionRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, phase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function switchConversation(id: string) {
    if (phase === "sending") return;
    setActiveConversation(id);
    setOpenCitation(null);
    setError(null);
    setPhase("idle");
    setQuestion("");
    if (!id) {
      setMessages([]);
      window.history.replaceState(null, "", `/app/${workspaceId}`);
      return;
    }
    const result = await loadConversation(id);
    if (!result.ok) {
      setMessages([]);
      setPhase("error");
      setError(result.error);
      return;
    }
    setMessages(result.messages);
    window.history.replaceState(null, "", `/app/${workspaceId}?c=${result.conversationId}`);
  }

  async function submit(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || phase === "sending") return;
    lastQuestionRef.current = trimmed;
    setQuestion("");
    setError(null);
    setOpenCitation(null);
    setPhase("sending");
    setMessages((prev) => [
      ...prev,
      { role: "user", content: trimmed, citations: [] },
      { role: "assistant", content: "", citations: [] },
    ]);

    const result = await askShelf({
      workspaceId,
      conversationId: activeConversation,
      question: trimmed,
    });

    if (!result.ok) {
      setMessages((prev) => prev.slice(0, -1));
      if (result.error !== "cancelled") {
        setPhase("error");
        setError(result.error);
      } else {
        setPhase("idle");
      }
      return;
    }

    if (result.conversationId) {
      setActiveConversation(result.conversationId);
      window.history.replaceState(null, "", `?c=${result.conversationId}`);
    }
    setPhase("idle");
    setMessages((prev) => [
      ...prev.slice(0, -1),
      { role: "assistant", content: result.content, citations: result.citations },
    ]);
  }

  const empty = messages.length === 0;
  const documentCount = Object.keys(documentTitles).length;

  return (
    <div className="glass rise flex h-full max-h-[74vh] w-full max-w-[420px] flex-col rounded-3xl">
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="mono text-[10px] uppercase tracking-[0.22em] text-cobalt">Ask this shelf</p>
          {conversations.length > 0 || activeConversation ? (
            <select
              aria-label="Pick a past conversation"
              value={activeConversation ?? ""}
              onChange={(event) => void switchConversation(event.target.value)}
              className="mono mt-1 max-w-[220px] truncate rounded-lg border border-line bg-well px-2 py-1 text-[11px] text-ink-2 outline-none focus:border-cobalt"
            >
              <option value="">new question</option>
              {conversations.map((conversation) => (
                <option key={conversation.id} value={conversation.id}>
                  {conversation.title}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the chat panel"
          className="mono rounded-full border border-line px-3 py-1 text-[10px] uppercase tracking-[0.18em] text-muted transition-colors hover:border-cobalt hover:text-cobalt-soft"
        >
          esc
        </button>
      </header>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="flex-1 space-y-5 overflow-y-auto px-5 py-5"
      >
        {empty ? (
          <div>
            <p className="text-sm leading-relaxed text-ink-2">
              Questions search every document on this shelf at once. Answers only speak from what
              was uploaded — each claim carries the number of the passage it came from.
            </p>
            {suggestions.length > 0 ? (
              <div className="mt-4 flex flex-col gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void submit(suggestion)}
                    className="rounded-xl border border-line bg-well/70 px-4 py-2.5 text-left text-sm text-ink-2 transition-colors hover:border-cobalt/60 hover:text-ink"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {messages.map((message, index) => {
          const key = `m${index}`;
          if (message.role === "user") {
            return (
              <p
                key={key}
                className="ml-auto max-w-[92%] rounded-2xl rounded-br-md bg-cobalt px-4 py-2.5 text-sm leading-relaxed text-paper"
              >
                {message.content}
              </p>
            );
          }

          if (!message.content) {
            return (
              <div key={key} className="space-y-2" aria-hidden>
                <div className="h-3 w-4/5 animate-pulse rounded bg-ink/15" />
                <div className="h-3 w-3/5 animate-pulse rounded bg-ink/15" />
                <p className="mono pt-1 text-[10px] uppercase tracking-[0.18em] text-muted breathe">
                  searching the shelf
                </p>
              </div>
            );
          }

          if (message.citations.length === 0) {
            return (
              <div
                key={key}
                className="rounded-2xl border border-line bg-well/80 px-4 py-3.5 text-sm leading-relaxed text-ink-2"
              >
                <MathText text={message.content} />
              </div>
            );
          }

          return (
            <div key={key} className="text-sm leading-[1.75] text-ink">
              {splitCitations(message.content).map((run, runIndex) => {
                const runKey = `${key}r${runIndex}`;
                if (run.marker === null) return <MathText key={runKey} text={run.text} />;
                const citation = message.citations.find((c) => c.id === run.marker);
                if (!citation) return <MathText key={runKey} text={run.text} />;
                const openSource =
                  openCitation && openCitation.key === runKey ? openCitation.citation : null;
                return (
                  <span key={runKey}>
                    <CitationChip
                      citation={citation}
                      active={openSource !== null}
                      onOpen={(c) => {
                        setOpenCitation(openSource ? null : { key: runKey, citation: c });
                        onCitationFocus(c.documentId);
                      }}
                    />
                    {openSource ? <CitationSource citation={openSource} /> : null}
                  </span>
                );
              })}
            </div>
          );
        })}

        {phase === "error" && error ? (
          <div
            role="alert"
            className="rounded-2xl border border-cobalt/40 bg-cobalt/10 px-4 py-3 text-sm leading-relaxed text-cobalt-soft"
          >
            {error}
            <button
              type="button"
              onClick={() => void submit(lastQuestionRef.current)}
              className="mono mt-2 block text-[10px] uppercase tracking-[0.18em] underline underline-offset-4 hover:text-ink"
            >
              try again
            </button>
          </div>
        ) : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(question);
        }}
        className="border-t border-line px-5 py-4"
      >
        <div className="flex items-end gap-3">
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit(question);
              }
            }}
            rows={2}
            maxLength={4000}
            autoFocus
            placeholder={phase === "sending" ? "Searching…" : "Ask across every file here…"}
            className="max-h-28 flex-1 resize-none rounded-xl border border-line bg-well px-4 py-2.5 text-sm leading-relaxed text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-cobalt"
          />
          <button
            type="submit"
            disabled={phase === "sending" || question.trim().length === 0}
            className="rounded-xl bg-cobalt px-4 py-3 text-sm font-medium text-paper transition-colors hover:bg-cobalt-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask
          </button>
        </div>
        <p className="mono mt-2 text-[10px] uppercase tracking-[0.18em] text-muted">
          {documentCount} document{documentCount === 1 ? "" : "s"} in scope · answers cite their
          passage
        </p>
      </form>
    </div>
  );
}
