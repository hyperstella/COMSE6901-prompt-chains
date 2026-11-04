-- Treendr Chains: the prompt chain tool (COMSE6901-prompt-chains).
--
-- Run this in the Supabase SQL editor AFTER the Treendr repo's
-- supabase/observability.sql, which creates prompt_chains, prompt_chain_steps,
-- prompt_chain_mix, llm_models, llm_providers, generation_requests and
-- llm_responses. Safe to re-run.
--
-- The tool reads and writes those tables as the service role, after checking
-- profiles.is_superadmin. Nothing here is readable by anon or authenticated.

-- ---------------------------------------------------------------------------
-- Steps: a third kind for the middle of longer chains
-- ---------------------------------------------------------------------------
-- The tool sets the kind from a step's place in the chain: step 1 is
-- 'describe' (it sees the photo), the last step is 'write' (its reply is the
-- result, which Treendr parses as the profile), anything between is 'text'.
alter table public.prompt_chain_steps drop constraint if exists prompt_chain_steps_kind_check;
alter table public.prompt_chain_steps
  add constraint prompt_chain_steps_kind_check check (kind in ('describe', 'text', 'write'));

-- Runs from the tool are logged next to Treendr's uploads and matchmaker runs.
alter table public.generation_requests drop constraint if exists generation_requests_kind_check;
alter table public.generation_requests
  add constraint generation_requests_kind_check check (kind in ('tree', 'compat', 'chain'));

-- ---------------------------------------------------------------------------
-- Results: every time a chain is run on a photo
-- ---------------------------------------------------------------------------
create table if not exists public.prompt_chain_runs (
  id          uuid primary key default gen_random_uuid(),
  chain_id    uuid references public.prompt_chains (id) on delete cascade,
  chain_name  text not null,                 -- kept as it was when the run happened
  user_id     uuid references auth.users (id) on delete set null,
  user_email  text,
  image_path  text,                          -- in the captioned-images bucket, for uploads; null for a Treendr tree photo
  image_url   text not null,
  spot        text,
  status      text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  error       text,
  output      text,                          -- the last step's reply: the result
  steps       jsonb not null default '[]'::jsonb,  -- [{position, name, model, output, latency_ms, status}]
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer
);
create index if not exists prompt_chain_runs_chain_idx on public.prompt_chain_runs (chain_id, started_at desc);

alter table public.prompt_chain_runs enable row level security;
revoke all on public.prompt_chain_runs from anon, authenticated;
