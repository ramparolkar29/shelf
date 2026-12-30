import { NextResponse, type NextRequest } from "next/server";
import { isAiConfigured, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { answerQuestion, retrieve, type HistoryTurn } from "@/lib/answer";
import { EmbeddingError } from "@/lib/embed";

export const maxDuration = 60;

const UUID_RE = /^[0-9a-f-]{36}$/i;

/** Restores one past conversation so a shared ?c= link keeps working. */
export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Storage is not set up yet. Add your Supabase keys to .env.local and restart." },
      { status: 503 },
    );
  }

  const id = new URL(request.url).searchParams.get("conversationId") ?? "";
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Unknown conversation." }, { status: 400 });
  }

  let supabase: Awaited<ReturnType<typeof createClient>>;
  let userId: string;
  try {
    supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please log in again." }, { status: 401 });
    userId = user.id;
  } catch {
    return NextResponse.json({ error: "Please log in again." }, { status: 401 });
  }

  const { data: conversation } = await supabase
    .from("shelf_conversations")
    .select("id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!conversation) {
    return NextResponse.json({ error: "That conversation no longer exists." }, { status: 404 });
  }

  const { data: rows } = await supabase
    .from("shelf_messages")
    .select("role, content, citations")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true })
    .limit(50);

  return NextResponse.json({
    conversationId: id,
    messages: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({
      role: row.role === "assistant" ? "assistant" : "user",
      content: String(row.content ?? ""),
      citations: Array.isArray(row.citations) ? row.citations : [],
    })),
  });
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Storage is not set up yet. Add your Supabase keys to .env.local and restart." },
      { status: 503 },
    );
  }
  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: "Answers need an AI_API_KEY. Add it to .env.local and restart." },
      { status: 503 },
    );
  }

  let payload: { workspaceId?: string; conversationId?: string; question?: string };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a question to ask." }, { status: 400 });
  }

  const workspaceId = String(payload.workspaceId ?? "");
  const conversationId = String(payload.conversationId ?? "");
  const question = String(payload.question ?? "").trim();

  if (!UUID_RE.test(workspaceId)) {
    return NextResponse.json({ error: "Pick a workspace first." }, { status: 400 });
  }
  if (!question || question.length > 4000) {
    return NextResponse.json({ error: "Ask a question between 1 and 4000 characters." }, { status: 400 });
  }

  let supabase: Awaited<ReturnType<typeof createClient>>;
  let userId: string;
  try {
    supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please log in again." }, { status: 401 });
    userId = user.id;
  } catch {
    return NextResponse.json({ error: "Please log in again." }, { status: 401 });
  }

  const { data: workspace } = await supabase
    .from("shelf_workspaces")
    .select("id, name")
    .eq("id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!workspace) {
    return NextResponse.json({ error: "That workspace no longer exists." }, { status: 404 });
  }

  let chatId = UUID_RE.test(conversationId) ? conversationId : "";

  if (chatId) {
    const { data: existing } = await supabase
      .from("shelf_conversations")
      .select("id")
      .eq("id", chatId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!existing) chatId = "";
  }

  if (!chatId) {
    const { data: created, error } = await supabase
      .from("shelf_conversations")
      .insert({
        user_id: userId,
        workspace_id: workspaceId,
        title: question.slice(0, 60),
      })
      .select("id")
      .single();
    if (error || !created) {
      console.error("[chat] conversation create failed", error?.message);
      return NextResponse.json({ error: "Could not start a chat right now." }, { status: 500 });
    }
    chatId = String(created.id);
  }

  const { data: prior } = await supabase
    .from("shelf_messages")
    .select("role, content")
    .eq("conversation_id", chatId)
    .order("created_at", { ascending: false })
    .limit(6);

  const history: HistoryTurn[] = ((prior ?? []) as { role: string; content: string }[])
    .reverse()
    .map((row) => ({ role: row.role === "assistant" ? "assistant" : "user", content: row.content }));

  const { error: userInsertError } = await supabase
    .from("shelf_messages")
    .insert({ conversation_id: chatId, user_id: userId, role: "user", content: question });
  if (userInsertError) {
    console.error("[chat] user message failed", userInsertError.message);
  }

  try {
    const chunks = await retrieve(supabase, workspaceId, question, userId);

    const documentIds = [...new Set(chunks.map((c) => c.documentId))];
    const titles: Record<string, string> = {};
    if (documentIds.length > 0) {
      const { data: docs } = await supabase
        .from("shelf_documents")
        .select("id, title")
        .in("id", documentIds);
      for (const doc of (docs ?? []) as { id: string; title: string }[]) {
        titles[doc.id] = doc.title;
      }
    }

    const answer = await answerQuestion(question, chunks, titles, history);

    await supabase.from("shelf_messages").insert({
      conversation_id: chatId,
      user_id: userId,
      role: "assistant",
      content: answer.content,
      citations: answer.citations,
    });

    return NextResponse.json({ conversationId: chatId, ...answer });
  } catch (error) {
    if (error instanceof EmbeddingError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    console.error("[chat] answer failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not answer that right now. Try again." }, { status: 500 });
  }
}
