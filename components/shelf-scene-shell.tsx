"use client";

import { useState } from "react";
import ShelfScene, { type SceneDocument } from "@/components/shelf-scene";

/**
 * Owns the selection state the scene and (later) the chat overlay share, and
 * gives keyboard users the same click targets the 3D canvas offers.
 */
export default function ShelfSceneShell({ documents }: { documents: SceneDocument[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (documents.length === 0) {
    return (
      <div className="flex h-[40vh] min-h-[300px] items-center justify-center rounded-3xl border border-line bg-ink/40">
        <p className="mono max-w-sm text-center text-[11px] uppercase leading-relaxed tracking-[0.18em] text-muted">
          The shelf stands empty. Uploaded documents appear here as cards you can click.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Documents on this shelf as cards">
      <ShelfScene documents={documents} selectedId={selectedId} onSelect={setSelectedId} />
      <p className="mono mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-muted">
        {selectedId
          ? "selected — the card leans forward"
          : "hover a card · click to pick it up"}
      </p>
      <ul className="sr-only">
        {documents.map((doc) => (
          <li key={doc.id}>
            <button
              type="button"
              onClick={() => setSelectedId(doc.id === selectedId ? null : doc.id)}
            >
              {doc.title} — {doc.chunkCount} chunks
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
