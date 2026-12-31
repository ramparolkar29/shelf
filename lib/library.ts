import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage } from "@/lib/client/chat";
import type { DocKind } from "@/lib/parse";

export type DocumentRow = {
  id: string;
  title: string;
  fileName: string;
  kind: DocKind;
  charCount: number;
  pageCount: number;
  chunkCount: number;
  createdAt: string;
};

export type WorkspaceRow = {
  id: string;
  name: string;
  createdAt: string;
  documentCount: number;
};

export type ConversationRow = {
  id: string;
  title: string;
};

const KINDS: DocKind[] = ["pdf", "text", "docx", "pptx"];

function kindOf(value: unknown): DocKind {
  return KINDS.includes(value as DocKind) ? (value as DocKind) : "text";
}

/**
 * Every query here is scoped by RLS to the signed-in user, so a foreign id
 * simply comes back empty rather than leaking a row.
 */
export async function listWorkspaces(db: SupabaseClient): Promise<WorkspaceRow[]> {
  const { data, error } = await db
    .from("shelf_workspaces")
    .select("id, name, created_at, shelf_documents(count)")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("[library] workspaces failed", error.message);
    return [];
  }

  return (data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const nested = row.shelf_documents;
    const count = Array.isArray(nested)
      ? Number((nested[0] as Record<string, unknown> | undefined)?.count ?? 0)
      : 0;
    return {
      id: String(row.id),
      name: String(row.name ?? "Untitled"),
      createdAt: String(row.created_at ?? ""),
      documentCount: Number.isFinite(count) ? count : 0,
    };
  });
}

export async function getWorkspace(db: SupabaseClient, id: string): Promise<WorkspaceRow | null> {
  const { data } = await db
    .from("shelf_workspaces")
    .select("id, name, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    name: String(row.name ?? "Untitled"),
    createdAt: String(row.created_at ?? ""),
    documentCount: 0,
  };
}

export async function listDocuments(db: SupabaseClient, workspaceId: string): Promise<DocumentRow[]> {
  const { data, error } = await db
    .from("shelf_documents")
    .select("id, title, file_name, kind, char_count, page_count, chunk_count, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(400);

  if (error) {
    console.error("[library] documents failed", error.message);
    return [];
  }

  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? "Untitled document"),
    fileName: String(row.file_name ?? ""),
    kind: kindOf(row.kind),
    charCount: Number(row.char_count ?? 0),
    pageCount: Number(row.page_count ?? 0),
    chunkCount: Number(row.chunk_count ?? 0),
    createdAt: String(row.created_at ?? ""),
  }));
}

export async function countConversations(db: SupabaseClient, workspaceId: string): Promise<number> {
  const { count } = await db
    .from("shelf_conversations")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}

/** Recent conversations for the picker inside the chat panel. */
export async function listConversations(
  db: SupabaseClient,
  workspaceId: string,
): Promise<ConversationRow[]> {
  const { data, error } = await db
    .from("shelf_conversations")
    .select("id, title")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("[library] conversations failed", error.message);
    return [];
  }

  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? "Conversation").slice(0, 60),
  }));
}

/** Messages of one conversation, oldest first, for ?c= hydration. */
export async function getConversationMessages(
  db: SupabaseClient,
  conversationId: string,
): Promise<ChatMessage[]> {
  const { data, error } = await db
    .from("shelf_messages")
    .select("role, content, citations")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    console.error("[library] conversation messages failed", error.message);
    return [];
  }

  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: String(row.content ?? ""),
    citations: Array.isArray(row.citations)
      ? (row.citations as ChatMessage["citations"])
      : [],
  }));
}

export function humanizeDate(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(time));
}
