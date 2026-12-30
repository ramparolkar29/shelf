import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { deleteWorkspace } from "@/app/actions/library";
import NewWorkspaceForm from "@/components/new-workspace-form";
import SetupNotice from "@/components/setup-notice";
import { isSupabaseConfigured } from "@/lib/env";
import { humanizeDate, listWorkspaces } from "@/lib/library";
import { createClient, currentUserId } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Your shelves — shelf",
};

export default function WorkspacesPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-14">
      <div className="rise">
        <p className="mono text-[11px] uppercase tracking-[0.22em] text-cobalt">Step 02 / 04</p>
        <h1 className="mt-5 text-4xl leading-[1.05] tracking-tight">
          A shelf is one subject you want to ask about.
        </h1>
        <p className="mt-5 max-w-xl leading-relaxed text-ink-2">
          Retrieval stays inside the shelf you are standing in, so a course folder never answers from
          a work project. Make one per topic and drop files straight into it.
        </p>
      </div>

      {isSupabaseConfigured() ? (
        <div className="mt-10">
          <NewWorkspaceForm />
        </div>
      ) : null}

      <Suspense fallback={<ShelvesSkeleton />}>
        <Shelves />
      </Suspense>
    </main>
  );
}

async function Shelves() {
  if (!isSupabaseConfigured()) return <SetupNotice className="mt-10" />;

  const userId = await currentUserId();
  if (!userId) redirect("/login?next=/app");

  const supabase = await createClient();
  const workspaces = await listWorkspaces(supabase);

  if (workspaces.length === 0) {
    return (
      <p className="mt-10 rounded-2xl border border-line px-6 py-10 text-center leading-relaxed text-ink-2">
        No shelves yet. Name the first one above — a subject, a class, a case.
      </p>
    );
  }

  return (
    <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {workspaces.map((workspace) => (
        <li key={workspace.id} className="group relative">
          <Link
            href={`/app/${workspace.id}`}
            className="block h-full rounded-2xl border border-line bg-panel p-6 transition-colors hover:border-cobalt/60"
          >
            <p className="mono text-[10px] uppercase tracking-[0.18em] text-muted">
              {workspace.documentCount === 1
                ? "1 document"
                : `${workspace.documentCount} documents`}
            </p>
            <h2 className="mt-3 text-lg leading-snug break-words text-ink">{workspace.name}</h2>
            <p className="mono mt-4 text-[11px] text-muted">
              started {humanizeDate(workspace.createdAt) || "recently"}
            </p>
          </Link>
          <form action={deleteWorkspace} className="absolute top-5 right-5">
            <input type="hidden" name="id" value={workspace.id} />
            <button
              type="submit"
              aria-label={`Delete the workspace ${workspace.name}`}
              className="mono text-[10px] uppercase tracking-[0.18em] text-muted transition-colors hover:text-cobalt-soft"
            >
              delete
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

function ShelvesSkeleton() {
  return (
    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-40 animate-pulse rounded-2xl border border-line bg-panel/60" />
      ))}
    </div>
  );
}
