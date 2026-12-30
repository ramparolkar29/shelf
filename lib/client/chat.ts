export type Citation = {
  id: number;
  documentId: string;
  title: string;
  label: string;
  snippet: string;
  similarity: number;
};

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
  citations: Citation[];
};

export type AskResult =
  | { ok: true; conversationId: string; content: string; citations: Citation[] }
  | { ok: false; error: string };

/**
 * One round trip to the grounded answer API. The server owns retrieval,
 * history and persistence; the client only renders what comes back and never
 * invents a reply when the request fails.
 */
export async function askShelf(input: {
  workspaceId: string;
  conversationId: string | null;
  question: string;
  signal?: AbortSignal;
}): Promise<AskResult> {
  let response: Response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: input.workspaceId,
        conversationId: input.conversationId ?? "",
        question: input.question,
      }),
      signal: input.signal,
    });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") return { ok: false, error: "cancelled" };
    return { ok: false, error: "Could not reach the server. Check your connection and try again." };
  }

  const data = (await response.json().catch(() => ({}))) as {
    conversationId?: string;
    content?: string;
    citations?: Citation[];
    error?: string;
  };

  if (!response.ok) {
    return { ok: false, error: data.error ?? "Could not answer that right now. Try again." };
  }

  return {
    ok: true,
    conversationId: String(data.conversationId ?? ""),
    content: String(data.content ?? ""),
    citations: Array.isArray(data.citations) ? data.citations : [],
  };
}

/** Loads one past conversation so switching stays client-side and the panel stays open. */
export async function loadConversation(
  conversationId: string,
): Promise<{ ok: true; conversationId: string; messages: ChatMessage[] } | { ok: false; error: string }> {
  let response: Response;
  try {
    response = await fetch(`/api/chat?conversationId=${encodeURIComponent(conversationId)}`);
  } catch {
    return { ok: false, error: "Could not reach the server. Check your connection and try again." };
  }

  const data = (await response.json().catch(() => ({}))) as {
    conversationId?: string;
    messages?: { role?: string; content?: string; citations?: unknown }[];
    error?: string;
  };

  if (!response.ok) {
    return { ok: false, error: data.error ?? "Could not load that conversation." };
  }

  return {
    ok: true,
    conversationId: String(data.conversationId ?? conversationId),
    messages: (Array.isArray(data.messages) ? data.messages : []).map((row) => ({
      role: row?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(row?.content ?? ""),
      citations: Array.isArray(row?.citations) ? (row.citations as Citation[]) : [],
    })),
  };
}

/** Splits an answer into plain runs and citation markers, in order. */
export function splitCitations(
  content: string,
): { text: string; marker: number | null }[] {
  const runs: { text: string; marker: number | null }[] = [];
  let cursor = 0;

  for (const match of content.matchAll(/\[(\d{1,2})\]/g)) {
    const start = match.index ?? 0;
    if (start > cursor) runs.push({ text: content.slice(cursor, start), marker: null });
    runs.push({ text: match[0], marker: Number(match[1]) });
    cursor = start + match[0].length;
  }

  if (cursor < content.length) runs.push({ text: content.slice(cursor), marker: null });
  return runs;
}
