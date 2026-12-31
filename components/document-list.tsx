import { removeDocument } from "@/app/actions/library";
import { humanizeDate, type DocumentRow } from "@/lib/library";

function meta(doc: DocumentRow): string {
  const parts: string[] = [];
  if (doc.kind === "pdf" && doc.pageCount > 0) parts.push(`${doc.pageCount} pages`);
  if (doc.kind === "pptx" && doc.pageCount > 0) parts.push(`${doc.pageCount} slides`);
  parts.push(`${doc.chunkCount} chunks`);
  parts.push(`${(doc.charCount / 1000).toFixed(1)}k chars`);
  const date = humanizeDate(doc.createdAt);
  if (date) parts.push(date);
  return parts.join(" · ");
}

/**
 * Plain DOM rows. They are the keyboard path to every document and the
 * reduced-motion fallback that the 3D scene above mirrors.
 */
export default function DocumentList({
  documents,
  workspaceId,
}: {
  documents: DocumentRow[];
  workspaceId: string;
}) {
  if (documents.length === 0) {
    return (
      <div className="rounded-2xl border border-line px-6 py-8 text-center">
        <p className="mono text-[11px] uppercase tracking-[0.22em] text-muted">Nothing here yet</p>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-2">
          This shelf is empty, so any question returns the honest answer. Upload a PDF, a note file
          or a DOCX above and it becomes searchable in one pass.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel">
      {documents.map((doc) => (
        <li
          key={doc.id}
          id={`doc-${doc.id}`}
          data-document-id={doc.id}
          className="scroll-mt-24 flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-well"
        >
          <span className="mono w-12 shrink-0 text-[10px] uppercase tracking-[0.18em] text-cobalt">
            {doc.kind}
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px] text-ink" title={doc.fileName}>
            {doc.title}
          </span>
          <span className="mono shrink-0 text-[11px] text-muted">{meta(doc)}</span>
          <form action={removeDocument} className="shrink-0">
            <input type="hidden" name="id" value={doc.id} />
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <button
              type="submit"
              aria-label={`Remove ${doc.title} from this workspace`}
              className="mono text-[10px] uppercase tracking-[0.18em] text-muted transition-colors hover:text-cobalt-soft"
            >
              remove
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
