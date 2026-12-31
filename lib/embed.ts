import "server-only";
import { embeddingConfig, isAiConfigured } from "@/lib/env";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const BATCH_SIZE = 96;

export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingError";
  }
}

// The REST API honours taskType/title/outputDimensionality only at the top
// level — inside embedContentConfig the dimension is silently ignored and the
// full 3072 comes back, which cannot fit the vector(768) column.
type EmbedRequest = {
  model: string;
  content: { parts: { text: string }[] };
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";
  title?: string;
  outputDimensionality: number;
};

type BatchResponse = {
  embeddings?: { values?: number[] }[];
};

async function callBatch(requests: EmbedRequest[], signal?: AbortSignal): Promise<number[][]> {
  const { model } = embeddingConfig();
  const key = process.env.AI_API_KEY ?? "";

  const res = await fetch(
    `${ENDPOINT}/${encodeURIComponent(model)}:batchEmbedContents?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requests }),
      signal,
    },
  );

  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new EmbeddingError(
      "The AI key was rejected. Check AI_API_KEY and AI_PROVIDER in .env.local.",
    );
  }
  if (res.status === 429) {
    throw new EmbeddingError("Embedding rate limit reached. Try again in a minute.");
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("[embed] api error", res.status, detail.slice(0, 300));
    throw new EmbeddingError("The embedding service is unavailable right now.");
  }

  const data = (await res.json()) as BatchResponse;
  const vectors = (data.embeddings ?? []).map((e) => e.values ?? []);
  if (vectors.length !== requests.length || vectors.some((v) => v.length === 0)) {
    throw new EmbeddingError("The embedding service returned an incomplete response.");
  }
  return vectors;
}

function buildRequest(text: string, kind: "document" | "query", title?: string): EmbedRequest {
  const { model, dimensions } = embeddingConfig();
  return {
    model: `models/${model}`,
    content: { parts: [{ text }] },
    taskType: kind === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
    ...(title ? { title } : {}),
    outputDimensionality: dimensions,
  };
}

/**
 * Embeds texts in order, batching to keep uploads to a handful of calls.
 * One retry with a backoff covers the transient 429/5xx that a burst of
 * uploads hits; anything worse surfaces as an EmbeddingError.
 */
export async function embedTexts(
  texts: string[],
  kind: "document" | "query",
  options: { title?: string; retryDelayMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (!isAiConfigured()) {
    throw new EmbeddingError("Embeddings need an AI_API_KEY. Add it to .env.local and restart.");
  }

  const realFetch = globalThis.fetch;
  if (options.fetchImpl) globalThis.fetch = options.fetchImpl;

  try {
    const { dimensions } = embeddingConfig();
    const out: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const slice = texts.slice(i, i + BATCH_SIZE);
      const requests = slice.map((t) => buildRequest(t, kind, options.title));

      let vectors: number[][];
      try {
        vectors = await callBatch(requests, AbortSignal.timeout(60_000));
      } catch (error) {
        const retryable =
          error instanceof EmbeddingError && /rate limit|unavailable/i.test(error.message);
        if (!retryable) throw error;
        await new Promise((r) => setTimeout(r, options.retryDelayMs ?? 1500));
        vectors = await callBatch(requests, AbortSignal.timeout(60_000));
      }

      for (const vector of vectors) {
        if (vector.length !== dimensions) {
          throw new EmbeddingError(
            `Expected ${dimensions}-dimension embeddings — the schema and EMBEDDING_MODEL disagree.`,
          );
        }
        out.push(vector);
      }
    }

    return out;
  } finally {
    if (options.fetchImpl) globalThis.fetch = realFetch;
  }
}
