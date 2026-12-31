/**
 * Single place where configuration is read, and the only place that decides
 * whether the app is "ready". Every server entry point checks these first so
 * an unconfigured deployment shows a setup screen instead of a raw error.
 */

export const EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;

export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_USER = 400;
export const MIN_DOC_CHARS = 200;

export function supabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
}

export function supabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
}

export function isSupabaseConfigured(): boolean {
  const url = supabaseUrl();
  return url.startsWith("https://") && url.includes(".supabase.co") && supabaseAnonKey().length > 20;
}

export function aiProvider(): "gemini" | "openai" {
  return (process.env.AI_PROVIDER ?? "gemini").trim().toLowerCase() === "openai"
    ? "openai"
    : "gemini";
}

export function isAiConfigured(): boolean {
  const key = (process.env.AI_API_KEY ?? "").trim();
  return key.length > 10 && !/^your[-_]/i.test(key) && !/^(paste|put|set)[- _]/i.test(key);
}

export function embeddingConfig() {
  return {
    model: (process.env.EMBEDDING_MODEL ?? EMBEDDING_MODEL).trim() || EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
  };
}

export function chatModel(): string {
  return (
    process.env.AI_MODEL?.trim() ||
    (aiProvider() === "openai" ? "gpt-4o-mini" : "gemini-3.5-flash-lite")
  );
}

/** What the setup screen tells the user to add. Never includes values. */
export function missingConfig(): string[] {
  const missing: string[] = [];
  if (!isSupabaseConfigured()) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  if (!isAiConfigured()) missing.push("AI_API_KEY");
  return [...new Set(missing)];
}
