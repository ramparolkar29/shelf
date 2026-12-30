import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  aiProvider,
  chatModel,
  embeddingConfig,
  isAiConfigured,
  isSupabaseConfigured,
  missingConfig,
} from "@/lib/env";

const keys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "AI_PROVIDER",
  "AI_API_KEY",
  "AI_MODEL",
  "EMBEDDING_MODEL",
] as const;

const original: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of keys) {
    original[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("isSupabaseConfigured", () => {
  it("is false with no env at all", () => {
    expect(isSupabaseConfigured()).toBe(false);
  });

  it("is false for a non-https url", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "a".repeat(40);
    expect(isSupabaseConfigured()).toBe(false);
  });

  it("is false for a placeholder key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "short";
    expect(isSupabaseConfigured()).toBe(false);
  });

  it("is true for a real-shaped url and key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "a".repeat(40);
    expect(isSupabaseConfigured()).toBe(true);
  });
});

describe("isAiConfigured", () => {
  it("is false when unset", () => {
    expect(isAiConfigured()).toBe(false);
  });

  it("is false for the example placeholder from .env.example", () => {
    process.env.AI_API_KEY = "your-key-here";
    expect(isAiConfigured()).toBe(false);
  });

  it("is false for an instruction placeholder", () => {
    process.env.AI_API_KEY = "paste-your-own-key-here-now";
    expect(isAiConfigured()).toBe(false);
  });

  it("is false for a short key", () => {
    process.env.AI_API_KEY = "abc";
    expect(isAiConfigured()).toBe(false);
  });

  it("is true for a long key", () => {
    process.env.AI_API_KEY = "AIza".padEnd(39, "x");
    expect(isAiConfigured()).toBe(true);
  });
});

describe("aiProvider", () => {
  it("defaults to gemini", () => {
    expect(aiProvider()).toBe("gemini");
  });

  it("accepts openai case-insensitively and ignores spaces", () => {
    process.env.AI_PROVIDER = "  OpenAI ";
    expect(aiProvider()).toBe("openai");
  });

  it("falls back to gemini for an unknown provider", () => {
    process.env.AI_PROVIDER = "groq";
    expect(aiProvider()).toBe("gemini");
  });
});

describe("embeddingConfig", () => {
  it("uses 768 dimensions so pgvector can index the column", () => {
    expect(embeddingConfig().dimensions).toBe(768);
  });

  it("defaults to the gemini embedding model", () => {
    expect(embeddingConfig().model).toBe("gemini-embedding-001");
  });

  it("allows an explicit model override", () => {
    process.env.EMBEDDING_MODEL = "custom-embed";
    expect(embeddingConfig().model).toBe("custom-embed");
  });
});

describe("chatModel", () => {
  it("picks a gemini default for the gemini provider", () => {
    expect(chatModel()).toContain("gemini");
  });

  it("picks an openai default for the openai provider", () => {
    process.env.AI_PROVIDER = "openai";
    expect(chatModel()).toContain("gpt");
  });

  it("honours AI_MODEL", () => {
    process.env.AI_MODEL = "some-model";
    expect(chatModel()).toBe("some-model");
  });
});

describe("missingConfig", () => {
  it("names every variable a fresh clone is missing", () => {
    expect(missingConfig()).toEqual(
      expect.arrayContaining([
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "AI_API_KEY",
      ]),
    );
  });

  it("is empty once everything is set", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "a".repeat(40);
    process.env.AI_API_KEY = "AIza".padEnd(39, "x");
    expect(missingConfig()).toEqual([]);
  });

  it("never leaks a secret value in the names it returns", () => {
    process.env.AI_API_KEY = "supersecretvalue123456";
    expect(missingConfig().join(",")).not.toContain("supersecretvalue123456");
  });
});
