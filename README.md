# shelf

Chat with your own documents. Upload files into a workspace, ask one question
across everything on the shelf, and get an answer that cites the exact passage
it came from — or an honest "nothing on this shelf covers that". Documents
float as cards in a three.js scene; clicking one opens a glass chat overlay.

Runs entirely on your own Supabase project and your own model key. No account
is shared, no document leaves your infrastructure except as text sent to the
embedding and answer APIs.

## Status (verified vs pending-environment)

| Area | State |
| --- | --- |
| Unit tests (106) | verified green |
| Type check, eslint, production build | verified green |
| Landing, login, app shell in a headless browser, zero console errors | verified |
| 3D scene paints real pixels under headless WebGL (SwiftShader) | verified |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Upload → parse → chunk → embed end-to-end | code + tests done; **needs a Supabase project to run** |
| Google OAuth sign-in end-to-end | code done; **needs the Google OAuth client** |
| Guest (anonymous) sessions | code done; **needs Anonymous sign-in enabled** |
| Grounded answers with citations | code + unit tests done; **needs `AI_API_KEY`** |
| Reduced-motion static frame of the scene | implemented; automated check skips until env exists |

The smoke test (`npm run verify`) exercises the configured paths when env is
present and reports the rest as honest skips — it never fakes a pass.

## Setup

### 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. SQL Editor → paste the whole of `supabase/schema.sql` → Run. This creates
   the `shelf_*` tables, RLS policies, the vector index and the
   `match_chunks` search function.
3. Authentication → URL Configuration → **Site URL**: `http://localhost:3000`
   (add your Vercel URL next to it once deployed). Add
   `http://localhost:3000/auth/callback` to Redirect URLs.
4. **Continue with Google** (primary sign-in):
   - Google Cloud Console → create an OAuth client (Web application).
     Authorized JavaScript origin: `http://localhost:3000`; Authorized
     redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
     (the dashboard's Google provider page shows this exact URL).
   - Publish the OAuth app (Testing mode only allows listed test users).
   - Paste the Client ID + Secret into Authentication → Providers → Google.
5. **Try as guest** (fallback): enable Authentication → Providers →
   **Anonymous sign-in**. Each guest gets a temporary session; nothing is
   retained after sign-out.

No SMTP or email-sending setup is needed anywhere.

### 2. Add `.env.local`

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same page — the publishable anon key. Every row is protected by RLS scoped to `auth.uid()`; the service-role key is never used anywhere |
| `AI_API_KEY` | Google AI Studio key (Gemini) or OpenAI key |
| `AI_PROVIDER` | optional, `openai` to switch providers |
| `AI_MODEL` | optional; defaults `gemini-3.5-flash-lite` / `gpt-4o-mini` |
| `EMBEDDING_MODEL` | optional; defaults `gemini-embedding-001` at 768 dims |

Restart the server after editing. Missing values show a setup screen that
names what is absent — values are never printed anywhere in the app.

### 3. Run

```bash
npm install
npm run dev        # http://localhost:3000
# or the production build
npm run build
npm start
```

Sign in with Google in one click — or open a guest session for a quick look.
First upload indexes in seconds; then ask across the whole shelf.

### Verify

```bash
npm test           # 106 unit tests
npm run build      # production bundle
npm run verify     # headless smoke against a running `npm start` server
```

The smoke test picks whichever Chromium it can find: `$SHELF_CHROME`, the
local Playwright cache, or Edge.

## Deploy to Vercel

1. Push this repo to GitHub, import it on Vercel.
2. Add the same environment variables in Project → Settings → Environment
   Variables.
3. In Supabase → URL Configuration, add `https://<your-app>.vercel.app` to
   Site URL / redirect list so the OTP email link returns to the right host.

## How it works

```
upload → parse (pdf/txt-md/docx/pptx) → chunk (~1,200 chars, overlapping)
      → Gemini embedding (768d) → Postgres + pgvector
ask   → embed question → match_chunks RPC → top passages into the prompt
      → grounded answer with [1][2] markers → stored conversation
```

Answers without matching passages say so plainly instead of inventing one.
