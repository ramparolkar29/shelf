import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import DocumentList from "@/components/document-list";
import SetupNotice from "@/components/setup-notice";
import ShelfSceneShell from "@/components/shelf-scene-shell";
import UploadForm from "@/components/upload-form";
import { isSupabaseConfigured } from "@/lib/env";
import {
  countConversations,
  getConversationMessages,
  getWorkspace,
  listConversations,
  listDocuments,
} from "@/lib/library";
import { createClient, currentUserId } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Shelf — your documents",
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

export default function WorkspacePage({
  params,
  searchParams,
}: PageProps<"/app/[workspaceId]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <Link
        href="/app"
        className="mono text-[11px] uppercase tracking-[0.2em] text-muted transition-colors hover:text-ink"
      >
        ← all shelves
      </Link>
      <Suspense fallback={<ShelfSkeleton />}>
        <Shelf params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Shelf({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  if (!UUID_RE.test(workspaceId)) notFound();
  const { c } = await searchParams;

  if (!isSupabaseConfigured()) return <SetupNotice className="mt-10 max-w-2xl" />;

  const userId = await currentUserId();
  if (!userId) redirect(`/login?next=${encodeURIComponent(`/app/${workspaceId}`)}`);

  const supabase = await createClient();
  const workspace = await getWorkspace(supabase, workspaceId);
  if (!workspace) notFound();

  const [documents, conversations, chats] = await Promise.all([
    listDocuments(supabase, workspaceId),
    listConversations(supabase, workspaceId),
    countConversations(supabase, workspaceId),
  ]);

  const requested = typeof c === "string" ? c : "";
  const openConversation = conversations.find((conversation) => conversation.id === requested);
  const initialMessages = openConversation
    ? await getConversationMessages(supabase, openConversation.id)
    : [];

  const suggestions = [
    ...documents.slice(0, 3).map((doc) => `Summarise ${doc.title}`),
    ...(documents.length > 1 ? ["What do these documents disagree about?"] : []),
  ];

  const chunks = documents.reduce((total, doc) => total + doc.chunkCount, 0);
  const pages = documents.reduce((total, doc) => total + doc.pageCount, 0);

  return (
    <>
      <header className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div className="rise">
          <h1 className="text-4xl leading-[1.05] tracking-tight break-words">{workspace.name}</h1>
          <p className="mono mt-4 text-[11px] uppercase tracking-[0.18em] text-ink-2">
            {documents.length === 1 ? "1 document" : `${documents.length} documents`} · {chunks}{" "}
            chunks{pages > 0 ? ` · ${pages} pages` : ""} · {chats}{" "}
            {chats === 1 ? "conversation" : "conversations"}
          </p>
        </div>
      </header>

      <div className="mt-10 space-y-8">
        <UploadForm workspaceId={workspaceId} />
        <ShelfSceneShell
          workspaceId={workspaceId}
          documents={documents}
          conversations={conversations}
          initialConversationId={openConversation ? openConversation.id : null}
          initialMessages={initialMessages}
          suggestions={suggestions}
        />
        <section aria-labelledby="document-index">
          <h2
            id="document-index"
            className="mono text-[11px] uppercase tracking-[0.22em] text-muted"
          >
            In this shelf
          </h2>
          <div className="mt-4">
            <DocumentList documents={documents} workspaceId={workspaceId} />
          </div>
        </section>
      </div>

      {documents.length === 0 ? (
        <p className="mono mt-10 text-[11px] uppercase leading-relaxed tracking-[0.18em] text-muted">
          Answers appear once the first file is indexed.
        </p>
      ) : null}
    </>
  );
}

function ShelfSkeleton() {
  return (
    <div aria-hidden className="mt-10 space-y-6">
      <div className="h-32 animate-pulse rounded-2xl border border-line bg-panel/60" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl border border-line bg-panel/60" />
        ))}
      </div>
    </div>
  );
}
