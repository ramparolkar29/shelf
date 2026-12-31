# shelf — design spec

**Status:** build complete 2026-12-30 — all gates green (106 tests, typecheck, lint, build, headless smoke); live end-to-end pending Supabase env + `AI_API_KEY`.
**Repo:** `D:\personal\shelf`

## What it is

A private "chat with your own documents" app. You upload files into a workspace,
shelf reads them, and you ask questions across everything in that workspace.
Every answer is grounded in the uploaded text and carries clickable source
citations. Reference for the capability: `github.com/Mintplex-Labs/anything-llm`.

## Locked decisions

| Question | Decision | Consequence |
| --- | --- | --- |
| Where | New standalone repo | No code shared with recall/aegis |
| Purpose | Demo **and** personal tool | Must run locally and deploy to Vercel with the same env vars |
| Store | Supabase Postgres + pgvector | One SQL file to run; embeddings live next to the text |
| Embeddings | Gemini `gemini-embedding-001`, `outputDimensionality: 768` | pgvector `vector` caps at 2,000 dims for HNSW, so 3072 is unusable; 768 truncates safely |
| Answers | Gemini (or OpenAI) via `AI_PROVIDER` / `AI_API_KEY` | Reuses his existing env contract |
| File types | PDF, TXT, MD, DOCX, PPTX | Four parsers, distinct failure messages |
| Organisation | Workspaces | workspace → documents → chunks, workspace → conversations → messages |
| Login | Supabase email OTP (magic-link, PKCE) | Real accounts, no passwords to remember |
| UI | True 3D scene (three.js) | Documents float as cards, camera drifts, click a card → glass chat overlay |

## Architecture

```
browser
  ├─ app/            landing + login (server components)
  ├─ shelf-scene     three.js canvas: workspace cards in 3D
  └─ chat-panel      glass overlay, streaming answers, citations
        │
        ▼  same-origin fetch / server actions
  app/api
  ├─ documents POST  upload → parse → chunk → embed → insert
  ├─ documents DELETE  remove doc + its chunks
  └─ chat     POST  question → embed → match_chunks → grounded answer
        │
        ▼
  lib/
  ├─ parse.ts    pdf | text | docx | pptx → plain text
  ├─ chunk.ts    text → overlapping chunks with page/char offsets
  ├─ embed.ts    batchEmbedContents, 768 dims, retry once
  ├─ retrieve.ts rpc match_chunks (cosine, top-k, RLS-scoped)
  ├─ answer.ts   citation-numbered prompt + response validation
  └─ env.ts      isSupabaseConfigured / isAiConfigured — fail closed
        │
        ▼
  Supabase Postgres (RLS: every row owned by auth.uid())
```

## Data model

`shelf_workspaces` → `shelf_documents` → `shelf_chunks` (embedding `vector(768)`,
HNSW cosine index). `shelf_workspaces` → `shelf_conversations` → `shelf_messages`
(role, content, citations jsonb).

Table names are prefixed with `shelf_` so this schema can coexist with other
apps in one Supabase project without colliding on the common `documents` name.

Row Level Security on every table: `using (auth.uid() = user_id)`. The service
role is never used; the app only ever holds the anon key.

## Retrieval and grounding rules

1. Question is embedded with the same model/dims as the documents.
2. `match_chunks` returns top-k (default 8) chunks from **that workspace only**.
3. Each retrieved chunk gets a stable id `[1..k]`; the prompt passes only those
   chunks, each wrapped in `<source id="n" title="…" location="…">`.
4. System prompt forbids outside knowledge and requires every factual sentence
   to end with a `[n]` marker. An answer with zero markers is treated as
   "not found in your documents", not as a successful answer.
5. If no chunk clears the similarity floor, the app says it could not find the
   topic in this workspace and lists what is in it. No invented answer, ever.

## UI direction

Dark stage, brand palette: ink `#17150f` background, cream `#f7f2e8` text,
terracotta `#e0613e` accent (support `#c74e2f`, `#ffb39c`), Space Grotesk for
UI and JetBrains Mono for ids, counts and citations. The 3D scene holds
document cards; chat opens as a translucent glass panel over it rather than a
new page, so the shelf stays visible while you talk to it.

Motion is slow enough to read as real movement (entrance ≥ 2.5 s, camera drift
is a drift, not a spin) and every animation has a `prefers-reduced-motion`
fallback that renders the static layout.

## Hard constraints

- No personal name, email or location anywhere in code, UI copy, logs, prompts,
  fixtures or docs. UI speaks in "your library", "you".
- Real integrations only. Missing env → a clean setup screen that names the
  exact variables to add, never a fake result and never a raw stack trace.
- Every server read of user data goes through RLS-scoped queries; no client-side
  table access with a service key.
- Upload limits: 6 MB per file, 400 docs per user, chunking bounded so one bad
  900-page PDF cannot exhaust the embedding quota.

## Out of scope for v1

Images/OCR, spreadsheets, public sharing of a workspace, mobile-native feel,
multi-user workspaces, reranking models, offline/local model fallback.
