# shelf — build walkthrough

Teaching notes for the finished build. What each part is, how it was made,
why that choice, and what breaks if you change it.

---

## 1 · What shelf is

- A private **"chat with your own documents"** app you run on your own keys.
- Upload PDF / TXT / MD / DOCX into a **workspace** ("shelf").
- Ask one question across the whole shelf → answer with **clickable `[1] [2]` citations**.
- No matching passage → it says so plainly. It never invents.
- Documents float as **cards in a real 3D scene** (three.js); clicking one opens a glass chat overlay.
- Purpose: pitch/demo **and** personal tool. Same env vars run it locally and on Vercel.

## 2 · How a question becomes an answer

```
upload → parse (pdf · txt/md · docx) → chunk (1,200 chars, 200 overlap)
      → Gemini embedding, 768 dims → Postgres + pgvector
ask   → embed the question → match_chunks RPC (top 8, floor 0.24)
      → passages into the prompt → grounded answer with [n] markers
      → invented markers stripped → stored as a conversation
```

- One chunk = one row = one citation. `[3]` in the answer always maps to chunk 3's file + snippet.
- History: last 6 turns are re-sent so follow-up questions work.
- Citations only survive if the model actually used them — unused sources are dropped, invented `[7]`s are stripped.

## 3 · Why these choices (and what breaks if changed)

| Choice | Why | Breaks if you… |
| --- | --- | --- |
| Supabase Postgres + pgvector | One SQL file, storage + auth + vectors in one place | move vectors out → you own sync + backup |
| 768-dim embeddings | pgvector HNSW index caps at **2,000 dims**; Gemini's native 3072 is unusable there | raise dims past 2000 → index build fails; change dims → **wipe `shelf_chunks` and re-ingest everything** |
| 1,200-char chunks with 200 overlap | Whole ideas fit; overlap stops answers cutting at boundaries | much bigger → citations point at vague walls; much smaller → context shatters |
| Email-free login: Google OAuth + guest | No SMTP to run, no sender email shown to users, no OTP delays | disable the Google provider → only guest sessions remain |
| Anon key only + RLS | `auth.uid()` on every table; the service-role key is never in the app | use service role in the browser → anyone can read all data |
| Real three.js scene (not CSS 3D) | Camera drift, depth fog, real perspective | drop it → the demo loses its hook |
| citations-or-nothing prompt | Grounding is the product | soften the prompt → hallucinated answers with fake sources |

## 4 · Dead ends hit during the build

- **Paragraph-boundary chunking first** → variable, sometimes huge chunks; citation labels got vague. Fixed size + overlap won.
- **`export const runtime` in route handlers** → Next 16 cacheComponents rejects it. Node.js is the default; delete the line.
- **Cookies/params outside `<Suspense>`** → prerender fails ("uncached or runtime data"). Every dynamic read moved inside Suspense; the shell layout reads no cookies at all.
- **Full `chrome.exe` headless** → "Target crashed". `chrome-headless-shell.exe` + `--use-angle=swiftshader` renders WebGL fine.
- **Playwright `networkidle` / `load`** → hangs forever (open RSC prefetch streams). Use `waitUntil: "commit"` + a short fixed wait.
- **`127.0.0.1` in dev** → Next's cross-origin protection blocks resources. Use `localhost`.
- **Stale `next start` on :3000** → `pkill -f "next start"` misses it; old chunk hashes 500. Kill the real PID via `netstat -ano` + `taskkill //PID <pid> //F`.
- **`THREE.Clock`** → deprecated; use `performance.now()`.

## 5 · Repo map

- `app/` — landing, login, app shell, `[workspaceId]` page; `api/chat`, `api/documents`, `auth/callback`.
- `lib/parse.ts` / `lib/chunk.ts` — file → text → chunks. `lib/embed.ts` — Gemini batch embeddings. `lib/answer.ts` — retrieve + prompt + citation hygiene. `lib/library.ts` — DB reads. `lib/env.ts` — the only place config is read.
- `components/shelf-scene.tsx` — the three.js canvas; `shelf-scene-shell.tsx` — stage + chat overlay; `chat-panel.tsx` + `citation-chip.tsx` — the glass chat.
- `supabase/schema.sql` — tables, RLS, vector index, `match_chunks`.
- `e2e/smoke.mjs` — headless smoke against `npm start`.
- `tests/` — 106 unit tests.

## 6 · Run it yourself

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start   # production
npm test             # 106 tests
npm run verify       # headless smoke (needs the prod server running)
```

Needs `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `AI_API_KEY`.
Supabase once: run `supabase/schema.sql` in the SQL editor; enable the Email provider; Site URL = `http://localhost:3000`.

**Knobs you can turn:** `CHUNK_SIZE` / `CHUNK_OVERLAP` (`lib/chunk.ts`), top-k `k=8` and `SIMILARITY_FLOOR` (`lib/answer.ts`), camera drift speed (`components/shelf-scene.tsx`), palette tokens (`app/globals.css`). Change embedding dims → re-ingest all documents.

## 7 · If someone asks you X, say Y

- **"Is my data sent to the AI?"** — Only extracted text goes to the embedding/answer model, on your own key. Files stay in your Supabase storage.
- **"Can it answer from the open internet?"** — No. It answers only from uploaded documents; with no match it says so.
- **"How do I know the answer is real?"** — Every claim carries `[n]`; clicking it shows the source passage and match score. Invented markers are stripped server-side.
- **"What if two documents disagree?"** — Ask it: the prompt is told to compare and cite both sides.
- **"Is it multi-user?"** — Accounts via one-click Google sign-in; every table is RLS-scoped to `auth.uid()`. Guests get a temporary session whose data isn't kept.
- **"Why not just use ChatGPT with files?"** — Your docs stay in your database, citations point at your exact text, and nothing trains anything.
- **"How big a file?"** — 6 MB per upload, 400 documents per account.
- **"What happens without keys?"** — A setup screen names exactly what is missing. It never fakes a result.

## 8 · Demo script — what to click, in order

1. Landing page: let the camera-drifting card cluster sit for a beat — the hook is the 3D shelf itself.
2. Click **Open your shelf** → **Continue with Google** (own account, data stays) — or **Try as guest** for a quick look.
3. Create a workspace named for the demo topic (e.g. "Course notes").
4. Upload one PDF by drag-drop; point at the card that appears on the shelf.
5. Click **Ask this shelf** → type a question whose answer lives mid-document.
6. In the answer, click a **[1]** chip: the source snippet opens and the matching card leans forward, its row scrolls into view.
7. Ask something the shelf cannot answer → show the honest "not on this shelf" card. That is the trust moment.
8. Refresh the page → the URL keeps `?c=…` so the conversation history is restored.

## 9 · Security in one glance

- Every database row carries `user_id` and is RLS-guarded with `auth.uid()` — anon key in the browser is safe by design.
- The service-role key appears nowhere in the app, client or server.
- Uploads are validated: type, 6 MB cap, 400 documents per account, minimum text length.
- Answers are grounded: only retrieved passages enter the prompt; citation markers that do not map to a real passage are stripped before storage.
- Secrets are never printed — the setup screen names missing variables, never their values.
- Sign-out clears the session; the middleware keeps signed-out users out of /app.

## 10 · Status

- Build complete: 106 tests, typecheck, lint, production build, headless smoke — all green.
- Pending your side: create the Supabase project, run `supabase/schema.sql`, add `.env.local`, create the Google OAuth client and enable Anonymous sign-in (see README).
- Live demo once keys are in: `http://localhost:3000` (or the Vercel URL after deploy).
