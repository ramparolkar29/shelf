"use client";

import { useActionState } from "react";
import { createWorkspace, type LibraryState } from "@/app/actions/library";

const IDLE: LibraryState = {};

export default function NewWorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspace, IDLE);

  return (
    <form action={action} className="glass flex flex-col gap-4 rounded-2xl p-6 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label htmlFor="workspace-name" className="mono text-[11px] uppercase tracking-[0.22em] text-muted">
          New workspace
        </label>
        <input
          id="workspace-name"
          name="name"
          required
          maxLength={80}
          placeholder="operating-systems, unit-2"
          autoComplete="off"
          className="mt-2 w-full rounded-xl border border-line bg-well px-4 py-3 text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-cobalt"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-cobalt px-5 py-3 font-medium text-paper transition-colors hover:bg-cobalt-soft disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create"}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm text-cobalt-soft sm:w-full">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
