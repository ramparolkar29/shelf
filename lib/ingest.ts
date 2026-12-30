import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkText, chunkLabel, type Chunk } from "@/lib/chunk";
import { embedTexts, EmbeddingError } from "@/lib/embed";
import { parseUpload, EmptyFileError, NoTextError, UnsupportedFileError } from "@/lib/parse";

const CHUNK_INSERT_BATCH = 500;
const MAX_TITLE = 120;

export type ChunkRow = {
  document_id: string;
  workspace_id: string;
  user_id: string;
  chunk_index: number;
  content: string;
  source_label: string;
  embedding: number[];
};

export type IngestedDocument = {
  id: string;
  title: string;
  kind: string;
  charCount: number;
  pageCount: number;
  chunkCount: number;
};

/** Display name for an upload: filename without its extension, length-capped. */
export function documentTitle(fileName: string): string {
  const base = fileName.replace(/[\\/]/g, "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  const clean = base.replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled document";
  return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1)}…` : clean;
}

/**
 * Pairs chunks with their vectors one to one. A mismatch means the embedding
 * service answered for a different batch, which would silently corrupt
 * retrieval, so it fails loudly instead.
 */
export function buildChunkRecords(args: {
  chunks: Chunk[];
  embeddings: number[][];
  documentId: string;
  workspaceId: string;
  userId: string;
}): ChunkRow[] {
  if (args.chunks.length !== args.embeddings.length) {
    throw new EmbeddingError(
      `Got ${args.embeddings.length} embeddings for ${args.chunks.length} chunks.`,
    );
  }
  return args.chunks.map((chunk, i) => ({
    document_id: args.documentId,
    workspace_id: args.workspaceId,
    user_id: args.userId,
    chunk_index: chunk.index,
    content: chunk.text,
    source_label: chunkLabel(chunk.text),
    embedding: args.embeddings[i],
  }));
}

export async function ingestDocument(args: {
  file: File;
  workspaceId: string;
  userId: string;
  db: SupabaseClient;
}): Promise<IngestedDocument> {
  const { file, workspaceId, userId, db } = args;

  const parsed = await parseUpload(file);
  const chunks = chunkText(parsed.text);
  if (chunks.length === 0) throw new NoTextError();

  const title = documentTitle(file.name);
  const embeddings = await embedTexts(
    chunks.map((c) => c.text),
    "document",
    { title },
  );

  const { data: doc, error: docError } = await db
    .from("shelf_documents")
    .insert({
      user_id: userId,
      workspace_id: workspaceId,
      title,
      file_name: file.name.slice(0, 200),
      mime: file.type.slice(0, 100),
      kind: parsed.kind,
      char_count: parsed.text.length,
      page_count: parsed.pageCount,
      chunk_count: chunks.length,
    })
    .select("id")
    .single();

  if (docError || !doc) {
    console.error("[ingest] document insert failed", docError?.message);
    throw new Error("Could not save that document.");
  }

  const documentId = String(doc.id);
  const rows = buildChunkRecords({ chunks, embeddings, documentId, workspaceId, userId });

  try {
    for (let i = 0; i < rows.length; i += CHUNK_INSERT_BATCH) {
      const { error } = await db.from("shelf_chunks").insert(rows.slice(i, i + CHUNK_INSERT_BATCH));
      if (error) throw error;
    }
  } catch (error) {
    // A document without chunks would answer "not found" forever, so it is
    // removed rather than left half-written.
    await db.from("shelf_documents").delete().eq("id", documentId).eq("user_id", userId);
    console.error("[ingest] chunk insert failed", error instanceof Error ? error.message : error);
    throw new Error("Could not index that document. Try again.");
  }

  return {
    id: documentId,
    title,
    kind: parsed.kind,
    charCount: parsed.text.length,
    pageCount: parsed.pageCount,
    chunkCount: chunks.length,
  };
}

export { EmptyFileError, NoTextError, UnsupportedFileError, EmbeddingError };
