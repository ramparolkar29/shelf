import { removeDocument } from "@/app/actions/library";
import { humanizeDate, type DocumentRow } from "@/lib/library";

function meta(doc: DocumentRow): string {
  const parts: string[] = [];
  if (doc.kind === "pdf" && doc.pageCount > 0) parts.push(`${doc.pageCount} pages`);
  parts.push(`${doc.chunkCount} chunks`);
  parts.push(`${(doc.charCount / 1000).toFixed(1)}k chars`);
  const date = humanizeDate(doc.createdAt);
  if (date) parts.push(date);
  return parts.join(" · ");
}

/**
 * Plain DOM cards. They are the keyboard path to every document and the
 * reduced-motion fallback that the 3D scene in ShelfScene mirrors.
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
      <div className="rounded-2xl border border-line px-6 py-10 text-center">
        <p className="mono text-[11px] uppercase tracking-[0.22em] text-muted">Nothing here yet</p>
        <p className="mx-auto mt-3 max-w-md leading-relaxed text-cream-2">
          This shelf is empty, so any question returns the honest answer. Upload a PDF, a note file
          or a DOCX above and it becomes searchable in one pass.
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {documents.map((doc) => (
        <li
          key={doc.id}
          id={`doc-${doc.id}`}
          data-document-id={doc.id}
          className="scroll-mt-24 rounded-2xl border border-line bg-ink p-5 transition-colors hover:border-clay/60"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="mono text-[10px] uppercase tracking-[0.18em] text-clay">{doc.kind}</p>
            <form action={removeDocument}>
              <input type="hidden" name="id" value={doc.id} />
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <button
                type="submit"
                aria-label={`Remove ${doc.title} from this workspace`}
                className="mono text-[10px] uppercase tracking-[0.18em] text-muted transition-colors hover:text-clay-soft"
              >
                remove
              </button>
            </form>
          </div>
          <h3 className="mt-3 text-[15px] leading-snug break-words text-cream">{doc.title}</h3>
          <p className="mono mt-3 text-[11px] text-muted">{meta(doc)}</p>
        </li>
      ))}
    </ul>
  );
}
