-- ============================================================
-- shelf — database schema
-- Run this whole file in Supabase Dashboard → SQL Editor → Run.
-- Safe to re-run: every object is created if missing and every
-- policy is dropped before it is recreated.
--
-- The app only ever uses the anon key. Nothing here needs the
-- service role, and no policy trusts the client.
-- ============================================================

create extension if not exists vector;

-- ── Workspaces ──────────────────────────────────────────────
-- A workspace is one subject: a course, a project, a case file.
-- Retrieval never crosses a workspace boundary.
create table if not exists public.shelf_workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create index if not exists shelf_workspaces_user_created_idx
  on public.shelf_workspaces (user_id, created_at desc);

alter table public.shelf_workspaces enable row level security;

drop policy if exists "shelf_workspaces_select_own" on public.shelf_workspaces;
create policy "shelf_workspaces_select_own" on public.shelf_workspaces
  for select using (auth.uid() = user_id);

drop policy if exists "shelf_workspaces_insert_own" on public.shelf_workspaces;
create policy "shelf_workspaces_insert_own" on public.shelf_workspaces
  for insert with check (auth.uid() = user_id);

drop policy if exists "shelf_workspaces_update_own" on public.shelf_workspaces;
create policy "shelf_workspaces_update_own" on public.shelf_workspaces
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "shelf_workspaces_delete_own" on public.shelf_workspaces;
create policy "shelf_workspaces_delete_own" on public.shelf_workspaces
  for delete using (auth.uid() = user_id);

-- ── Documents ───────────────────────────────────────────────
-- Metadata only. The readable text lives in shelf_chunks so a
-- deleted document cannot leave orphaned embeddings behind.
create table if not exists public.shelf_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.shelf_workspaces (id) on delete cascade,
  title text not null,
  file_name text not null,
  mime text not null default '',
  kind text not null check (kind in ('pdf', 'text', 'docx', 'pptx')),
  char_count int not null default 0,
  page_count int not null default 0,
  chunk_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists shelf_documents_workspace_idx
  on public.shelf_documents (workspace_id, created_at desc);
create index if not exists shelf_documents_user_idx
  on public.shelf_documents (user_id);

alter table public.shelf_documents enable row level security;

drop policy if exists "shelf_documents_select_own" on public.shelf_documents;
create policy "shelf_documents_select_own" on public.shelf_documents
  for select using (auth.uid() = user_id);

drop policy if exists "shelf_documents_insert_own" on public.shelf_documents;
create policy "shelf_documents_insert_own" on public.shelf_documents
  for insert with check (auth.uid() = user_id);

drop policy if exists "shelf_documents_delete_own" on public.shelf_documents;
create policy "shelf_documents_delete_own" on public.shelf_documents
  for delete using (auth.uid() = user_id);

-- v2: pptx support. create table if not exists never rewrites an existing
-- check constraint, so re-running this file relaxes the stored one in place.
alter table public.shelf_documents drop constraint if exists shelf_documents_kind_check;
alter table public.shelf_documents
  add constraint shelf_documents_kind_check
  check (kind in ('pdf', 'text', 'docx', 'pptx'));

-- ── Chunks ──────────────────────────────────────────────────
-- 768 dimensions, not 3072: pgvector can only build an HNSW index on a
-- `vector` column up to 2,000 dimensions, so the Gemini embedding is
-- truncated at write time and the same value is used for queries.
create table if not exists public.shelf_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.shelf_documents (id) on delete cascade,
  workspace_id uuid not null references public.shelf_workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chunk_index int not null,
  content text not null,
  source_label text not null default '',
  embedding vector(768) not null,
  unique (document_id, chunk_index)
);

create index if not exists shelf_chunks_workspace_idx
  on public.shelf_chunks (workspace_id);
create index if not exists shelf_chunks_embedding_idx
  on public.shelf_chunks using hnsw (embedding vector_cosine_ops);

alter table public.shelf_chunks enable row level security;

drop policy if exists "shelf_chunks_select_own" on public.shelf_chunks;
create policy "shelf_chunks_select_own" on public.shelf_chunks
  for select using (auth.uid() = user_id);

drop policy if exists "shelf_chunks_insert_own" on public.shelf_chunks;
create policy "shelf_chunks_insert_own" on public.shelf_chunks
  for insert with check (auth.uid() = user_id);

drop policy if exists "shelf_chunks_delete_own" on public.shelf_chunks;
create policy "shelf_chunks_delete_own" on public.shelf_chunks
  for delete using (auth.uid() = user_id);

-- ── Conversations ───────────────────────────────────────────
create table if not exists public.shelf_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.shelf_workspaces (id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now()
);

create index if not exists shelf_conversations_workspace_idx
  on public.shelf_conversations (workspace_id, created_at desc);
create index if not exists shelf_conversations_user_idx
  on public.shelf_conversations (user_id);

alter table public.shelf_conversations enable row level security;

drop policy if exists "shelf_conversations_select_own" on public.shelf_conversations;
create policy "shelf_conversations_select_own" on public.shelf_conversations
  for select using (auth.uid() = user_id);

drop policy if exists "shelf_conversations_insert_own" on public.shelf_conversations;
create policy "shelf_conversations_insert_own" on public.shelf_conversations
  for insert with check (auth.uid() = user_id);

drop policy if exists "shelf_conversations_update_own" on public.shelf_conversations;
create policy "shelf_conversations_update_own" on public.shelf_conversations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "shelf_conversations_delete_own" on public.shelf_conversations;
create policy "shelf_conversations_delete_own" on public.shelf_conversations
  for delete using (auth.uid() = user_id);

-- ── Messages ────────────────────────────────────────────────
-- citations stores [{id, documentId, title, label, snippet, similarity}]
-- so a past answer stays explainable after a document is deleted.
create table if not exists public.shelf_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.shelf_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists shelf_messages_conversation_idx
  on public.shelf_messages (conversation_id, created_at);
create index if not exists shelf_messages_user_idx
  on public.shelf_messages (user_id);

alter table public.shelf_messages enable row level security;

drop policy if exists "shelf_messages_select_own" on public.shelf_messages;
create policy "shelf_messages_select_own" on public.shelf_messages
  for select using (auth.uid() = user_id);

drop policy if exists "shelf_messages_insert_own" on public.shelf_messages;
create policy "shelf_messages_insert_own" on public.shelf_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "shelf_messages_delete_own" on public.shelf_messages;
create policy "shelf_messages_delete_own" on public.shelf_messages
  for delete using (auth.uid() = user_id);

-- ── Retrieval ───────────────────────────────────────────────
-- SECURITY DEFINER is required for the HNSW scan to stay fast, so the
-- owner's row-level security is bypassed here. That is safe only because
-- the predicate filters on auth.uid() itself — a caller cannot pass a
-- different user id, and a workspace id that is not theirs returns no rows.
create or replace function public.match_chunks(
  p_workspace uuid,
  query_embedding vector(768),
  k int default 8,
  min_similarity float default 0.24
)
returns table (
  id uuid,
  document_id uuid,
  content text,
  source_label text,
  similarity float
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.document_id,
    c.content,
    c.source_label,
    (1 - (c.embedding <=> query_embedding))::float as similarity
  from public.shelf_chunks c
  where c.workspace_id = p_workspace
    and c.user_id = auth.uid()
    and (1 - (c.embedding <=> query_embedding))::float >= min_similarity
  order by c.embedding <=> query_embedding
  limit greatest(1, least(k, 24));
$$;

revoke all on function public.match_chunks(uuid, vector(768), int, float) from public;
grant execute on function public.match_chunks(uuid, vector(768), int, float) to authenticated;

-- ── Grants ──────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.shelf_workspaces to authenticated;
grant select, insert, delete on public.shelf_documents to authenticated;
grant select, insert, delete on public.shelf_chunks to authenticated;
grant select, insert, update, delete on public.shelf_conversations to authenticated;
grant select, insert, delete on public.shelf_messages to authenticated;
