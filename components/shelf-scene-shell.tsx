"use client";

import { useCallback, useRef, useState } from "react";
import ChatPanel from "@/components/chat-panel";
import ShelfScene, { type SceneDocument } from "@/components/shelf-scene";
import type { ChatMessage } from "@/lib/client/chat";

/**
 * The workspace stage: the 3D shelf, the floating "ask" affordance and the
 * glass chat overlay share selection state here, so clicking a citation
 * highlight can lean the matching card forward and scroll its row.
 */
export default function ShelfSceneShell({
  workspaceId,
  documents,
  conversations,
  initialConversationId,
  initialMessages,
  suggestions,
}: {
  workspaceId: string;
  documents: SceneDocument[];
  conversations: { id: string; title: string }[];
  initialConversationId: string | null;
  initialMessages: ChatMessage[];
  suggestions: string[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const askButtonRef = useRef<HTMLButtonElement>(null);

  const closeChat = useCallback(() => {
    setChatOpen(false);
    askButtonRef.current?.focus();
  }, []);

  const focusCitation = useCallback((documentId: string) => {
    setSelectedId(documentId);
    document.getElementById(`doc-${documentId}`)?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, []);

  if (documents.length === 0) {
    return (
      <div className="flex h-[40vh] min-h-[300px] items-center justify-center rounded-3xl border border-line bg-panel/40">
        <p className="mono max-w-sm text-center text-[11px] uppercase leading-relaxed tracking-[0.18em] text-muted">
          The shelf stands empty. Uploaded documents appear here as cards you can click.
        </p>
      </div>
    );
  }

  const documentTitles = Object.fromEntries(documents.map((doc) => [doc.id, doc.title]));

  return (
    <section aria-label="Documents on this shelf as cards" className="relative">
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

      <div className="pointer-events-none absolute inset-x-0 bottom-16 z-10 flex justify-center">
        <button
          ref={askButtonRef}
          type="button"
          onClick={() => setChatOpen(true)}
          className="pointer-events-auto rounded-full border border-cobalt/50 bg-cobalt/90 px-6 py-3 text-sm font-medium text-paper shadow-[0_18px_50px_-12px_rgba(5,48,199,0.40)] transition-transform hover:scale-[1.04] hover:bg-cobalt-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
        >
          Ask this shelf
        </button>
      </div>

      {chatOpen ? (
        <div className="absolute right-3 top-3 z-20 w-[min(440px,calc(100%-1.5rem))]">
          <ChatPanel
            workspaceId={workspaceId}
            conversationId={initialConversationId}
            conversations={conversations}
            initialMessages={initialMessages}
            suggestions={suggestions}
            documentTitles={documentTitles}
            onClose={closeChat}
            onCitationFocus={focusCitation}
          />
        </div>
      ) : null}
    </section>
  );
}
