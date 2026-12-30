import { NextResponse, type NextRequest } from "next/server";
import { isAiConfigured, isSupabaseConfigured, MAX_DOCUMENTS_PER_USER, MAX_UPLOAD_BYTES } from "@/lib/env";
import { accepts } from "@/lib/parse";
import { ingestDocument, EmptyFileError, NoTextError, UnsupportedFileError, EmbeddingError } from "@/lib/ingest";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

function setupGuard() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Storage is not set up yet. Add your Supabase keys to .env.local and restart." },
      { status: 503 },
    );
  }
  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: "Indexing needs an AI_API_KEY for embeddings. Add it to .env.local and restart." },
      { status: 503 },
    );
  }
  return null;
}

export async function POST(request: NextRequest) {
  const guard = setupGuard();
  if (guard) return guard;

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

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Attach a file to upload." }, { status: 400 });
  }

  const file = form.get("file");
  const workspaceId = String(form.get("workspaceId") ?? "");

  if (!(file instanceof File)) return NextResponse.json({ error: "Attach a file to upload." }, { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    return NextResponse.json({ error: "Pick a workspace first." }, { status: 400 });
  }
  if (!accepts(file.name, file.type)) {
    return NextResponse.json({ error: "Only PDF, TXT, MD and DOCX files can be added." }, { status: 415 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "That file is larger than 6 MB. Split it or export a smaller copy." },
      { status: 413 },
    );
  }

  const { data: workspace, error: wsError } = await supabase
    .from("shelf_workspaces")
    .select("id")
    .eq("id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (wsError || !workspace) {
    return NextResponse.json({ error: "That workspace no longer exists." }, { status: 404 });
  }

  const { count } = await supabase
    .from("shelf_documents")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if ((count ?? 0) >= MAX_DOCUMENTS_PER_USER) {
    return NextResponse.json(
      { error: `Your shelf holds ${MAX_DOCUMENTS_PER_USER} documents. Delete a few and try again.` },
      { status: 409 },
    );
  }

  try {
    const document = await ingestDocument({ file, workspaceId, userId, db: supabase });
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    if (error instanceof EmptyFileError) {
      return NextResponse.json({ error: "That file is empty." }, { status: 400 });
    }
    if (error instanceof UnsupportedFileError) {
      return NextResponse.json({ error: "Only PDF, TXT, MD and DOCX files can be added." }, { status: 415 });
    }
    if (error instanceof NoTextError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    if (error instanceof EmbeddingError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    console.error("[documents] ingest failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not index that file. Try again." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const guard = setupGuard();
  if (guard) return guard;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please log in again." }, { status: 401 });

    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: "Unknown document." }, { status: 400 });
    }

    // Chunks disappear with it through ON DELETE CASCADE.
    const { error } = await supabase
      .from("shelf_documents")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[documents] delete failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not delete that document." }, { status: 500 });
  }
}
