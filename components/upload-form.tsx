"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MAX_UPLOAD_BYTES } from "@/lib/env";

type Phase = "idle" | "busy" | "done" | "error";

const ACCEPT = ".pdf,.txt,.md,.markdown,.docx,.pptx";

export default function UploadForm({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);

  async function send(file: File) {
    setPhase("busy");
    setMessage("");

    if (file.size > MAX_UPLOAD_BYTES) {
      setPhase("error");
      setMessage("That file is larger than 6 MB. Split it or export a smaller copy.");
      return;
    }

    const body = new FormData();
    body.append("file", file);
    body.append("workspaceId", workspaceId);

    try {
      const res = await fetch("/api/documents", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPhase("error");
        setMessage(data.error ?? "Could not index that file. Try again.");
        return;
      }
      setPhase("done");
      setMessage(`${file.name} is on the shelf.`);
      router.refresh();
      window.setTimeout(() => setPhase("idle"), 2600);
    } catch {
      setPhase("error");
      setMessage("Could not reach the server. Check your connection and try again.");
    }
  }

  const busy = phase === "busy";

  return (
    <form
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) void send(file);
      }}
      className={`rounded-2xl border border-dashed p-6 transition-colors ${
        dragging ? "border-cobalt bg-cobalt/10" : "border-line bg-panel/60"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void send(file);
          event.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mono text-[11px] uppercase tracking-[0.22em] text-muted">Add documents</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Drop a file here, or pick one. PDF, TXT, MD, DOCX and PPTX — up to 6 MB each.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="rounded-xl border border-line px-5 py-3 text-sm font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt-soft disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? "Indexing…" : "Choose a file"}
        </button>
      </div>

      {busy ? (
        <p className="mono mt-4 text-[11px] tracking-[0.18em] text-cobalt-soft uppercase breathe">
          reading · chunking · embedding
        </p>
      ) : null}

      {phase === "done" ? <p className="mt-4 text-sm text-good">{message}</p> : null}
      {phase === "error" ? (
        <p role="alert" className="mt-4 text-sm leading-relaxed text-cobalt-soft">
          {message}
        </p>
      ) : null}
    </form>
  );
}
