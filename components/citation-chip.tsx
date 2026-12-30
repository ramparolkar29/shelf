"use client";

import type { Citation } from "@/lib/client/chat";

export function CitationChip({
  citation,
  active,
  onOpen,
}: {
  citation: Citation;
  active: boolean;
  onOpen: (citation: Citation) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(citation)}
      aria-expanded={active}
      aria-label={`Source ${citation.id}: ${citation.title}${citation.label ? `, ${citation.label}` : ""}`}
      title={`${citation.title}${citation.label ? ` — ${citation.label}` : ""}`}
      className={`mono rounded px-1 text-[11px] leading-none transition-colors ${
        active ? "bg-cobalt text-paper" : "bg-cobalt/25 text-cobalt-soft hover:bg-cobalt/45"
      }`}
    >
      {citation.id}
    </button>
  );
}

export function CitationSource({ citation }: { citation: Citation }) {
  return (
    <blockquote className="mt-3 rounded-xl border border-cobalt/35 bg-cobalt/10 px-4 py-3">
      <p className="mono text-[10px] uppercase tracking-[0.18em] text-cobalt-soft">
        [{citation.id}] {citation.title}
        {citation.label ? ` — ${citation.label}` : ""} · {Math.round(citation.similarity * 100)}%
        match
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">{citation.snippet}</p>
    </blockquote>
  );
}
