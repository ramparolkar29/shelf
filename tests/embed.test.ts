import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EmbeddingError, embedTexts } from "@/lib/embed";

const keys = ["AI_API_KEY", "AI_PROVIDER", "EMBEDDING_MODEL"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of keys) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  process.env.AI_API_KEY = "AIza".padEnd(39, "x");
});

afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function full(first: number): number[] {
  return [first, ...Array.from({ length: 767 }, () => 0.5)];
}

function ok(value: number[]) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ embeddings: [{ values: value }] }),
    text: async () => "",
  } as Response;
}

type BatchRequest = {
  model?: string;
  content?: { parts?: { text?: string }[] };
  embedContentConfig?: Record<string, string | number | boolean | undefined>;
};

type BatchBody = { requests: BatchRequest[] };

function recorder(response: (body: BatchBody) => Response) {
  const calls: { url: string; body: BatchBody }[] = [];
  const impl = (async (url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as BatchBody;
    calls.push({ url: String(url), body });
    return response(body);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("embedTexts", () => {
  it("refuses before any network call when the key is missing", async () => {
    delete process.env.AI_API_KEY;
    const { impl, calls } = recorder(() => ok([1]));
    await expect(embedTexts(["a"], "document", { fetchImpl: impl })).rejects.toBeInstanceOf(
      EmbeddingError,
    );
    expect(calls).toHaveLength(0);
  });

  it("asks for 768 dimensions so pgvector can index the column", async () => {
    const { impl, calls } = recorder(() => ok(Array.from({ length: 768 }, (_, i) => i / 768)));
    await embedTexts(["hello"], "document", { title: "notes.pdf", fetchImpl: impl });

    const request = calls[0].body.requests[0];
    expect(request.embedContentConfig?.outputDimensionality).toBe(768);
    expect(request.embedContentConfig?.autoTruncate).toBe(true);
  });

  it("posts to the batch embedding endpoint for the configured model", async () => {
    const { impl, calls } = recorder((body) => ({
      ok: true,
      status: 200,
      json: async () => ({ embeddings: body.requests.map(() => ({ values: full(0.1) })) }),
      text: async () => "",
    }) as Response);
    await embedTexts(["a", "b"], "document", { fetchImpl: impl });

    expect(calls[0].url).toContain("models/gemini-embedding-001:batchEmbedContents");
    expect(calls[0].url).toContain("key=");
    expect(calls[0].body.requests).toHaveLength(2);
    expect(calls[0].body.requests[0].model).toBe("models/gemini-embedding-001");
  });

  it("marks documents for retrieval with a title and queries without one", async () => {
    const doc = recorder(() => ok(Array.from({ length: 768 }, () => 0.1)));
    await embedTexts(["text"], "document", { title: "chapter.pdf", fetchImpl: doc.impl });
    expect(doc.calls[0].body.requests[0].embedContentConfig?.taskType).toBe("RETRIEVAL_DOCUMENT");
    expect(doc.calls[0].body.requests[0].embedContentConfig?.title).toBe("chapter.pdf");

    const query = recorder(() => ok(Array.from({ length: 768 }, () => 0.1)));
    await embedTexts(["what is a btree"], "query", { fetchImpl: query.impl });
    expect(query.calls[0].body.requests[0].embedContentConfig?.taskType).toBe("RETRIEVAL_QUERY");
    expect(query.calls[0].body.requests[0].embedContentConfig?.title).toBeUndefined();
  });

  it("keeps results in input order across batches", async () => {
    const texts = Array.from({ length: 200 }, (_, i) => `chunk ${i}`);
    const impl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as BatchBody;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          embeddings: body.requests.map((r) => ({
            values: full(String(r.content?.parts?.[0]?.text ?? "").length),
          })),
        }),
        text: async () => "",
      } as Response;
    }) as unknown as typeof fetch;

    const out = await embedTexts(texts, "document", { fetchImpl: impl });
    expect(out).toHaveLength(200);
    expect(out[0][0]).toBe("chunk 0".length);
    expect(out[199][0]).toBe("chunk 199".length);
  });

  it("names AI_API_KEY when the key is rejected", async () => {
    const impl = (async () => ({
      ok: false,
      status: 401,
      json: async () => ({}),
      text: async () => "unauthorized",
    })) as unknown as typeof fetch;

    await expect(embedTexts(["a"], "query", { fetchImpl: impl })).rejects.toThrow(/AI_API_KEY/);
  });

  it("retries once on a rate limit and succeeds", async () => {
    let attempt = 0;
    const impl = (async () => {
      attempt += 1;
      if (attempt === 1) {
        return { ok: false, status: 429, json: async () => ({}), text: async () => "" } as Response;
      }
      return ok(full(0.1));
    }) as unknown as typeof fetch;

    const out = await embedTexts(["a"], "query", { fetchImpl: impl, retryDelayMs: 0 });
    expect(attempt).toBe(2);
    expect(out).toEqual([full(0.1)]);
  });

  it("rejects a vector whose length disagrees with the schema", async () => {
    const { impl } = recorder(() => ok([0.1, 0.2, 0.3]));
    await expect(embedTexts(["a"], "query", { fetchImpl: impl })).rejects.toThrow(
      /dimension/,
    );
  });

  it("returns nothing for an empty list", async () => {
    const { impl, calls } = recorder(() => ok([0.1]));
    expect(await embedTexts([], "document", { fetchImpl: impl })).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
