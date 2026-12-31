# Contributing

Small, focused pull requests are easier to review than big ones. One behaviour
per PR, and keep the diff honest — no drive-by reformatting.

## Before you open a PR

```bash
npm install
npm run typecheck   # next typegen + tsc
npm run lint        # eslint .
npm test            # vitest
npm run build       # production bundle with no backend configured
```

All four must pass; CI runs the same set. The build is expected to succeed with
empty `NEXT_PUBLIC_SUPABASE_*` values — pages render their setup screen instead
of touching Supabase at build time.

## Where things live

- Retrieval and ingestion logic: `lib/` — pure modules, unit-tested under
  `tests/`. New maths goes here rather than into a component.
- 3D card layout maths: `lib/three/cards.ts` (not the scene component).
- 404 water physics: `lib/sink.ts`.
- Screens: `app/(shell)/app/…`; the three.js host and renderer are split into
  `components/shelf-scene-shell.tsx` (mounting, fallbacks) and
  `components/shelf-scene.tsx` (scene graph).

Two rules the tests protect: retrieval stays scoped to the workspace being
viewed, and an answer either names the file and passage it came from or says
plainly that nothing on the shelf covers the question.

## Style

TypeScript strict, no `any` in tests, no comments that restate the code.
Conventional commit prefixes (`feat:`, `fix:`, `chore:`, `docs:`) with the "why"
in the body.
