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
        active ? "bg-clay text-stage" : "bg-clay/25 text-clay-soft hover:bg-clay/45"
      }`}
    >
      {citation.id}
    </button>
  );
}

export function CitationSource({ citation }: { citation: Citation }) {
  return (
    <blockquote className="mt-3 rounded-xl border border-clay/35 bg-clay/10 px-4 py-3">
      <p className="mono text-[10px] uppercase tracking-[0.18em] text-clay-soft">
        [{citation.id}] {citation.title}
        {citation.label ? ` — ${citation.label}` : ""} · {Math.round(citation.similarity * 100)}%
        match
      </p>
      <p className="mt-2 text-sm leading-relaxed text-cream-2">{citation.snippet}</p>
    </blockquote>
  );
}
