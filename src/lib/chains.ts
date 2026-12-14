import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { RunStep } from "./types";

/**
 * Reads and writes for the prompt chain tables (supabase/observability.sql in
 * the Treendr repo, plus prompt_chain_runs from supabase/chains_tool.sql here).
 * Everything runs as the service role, after requireSuperadmin().
 */

/** What a step is to Treendr's own upload pipeline. The tool sets it from the order (see kindFor). */
export type StepKind = "describe" | "text" | "write";

export type ProviderRow = {
  slug: string;
  name: string;
  base_url: string;
  auth_kind: "api_key" | "oidc" | "none";
  api_key_env: string | null;
  is_active: boolean;
};

export type ModelRow = {
  id: string;
  name: string;
  label: string | null;
  supports_vision: boolean;
  reasoning_effort: string | null;
  is_active: boolean;
  llm_providers: ProviderRow | null;
};

export type Chain = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Step = {
  id: string;
  chain_id: string;
  position: number;
  kind: StepKind;
  name: string;
  system_prompt: string;
  user_prompt: string | null;
  temperature: number;
  max_tokens: number;
  model_id: string | null;
  fallback_model_id: string | null;
  updated_at: string;
  model: ModelRow | null;
  fallback: ModelRow | null;
};

export type Run = {
  id: string;
  chain_id: string | null;
  chain_name: string;
  user_email: string | null;
  image_url: string;
  spot: string | null;
  status: "running" | "succeeded" | "failed";
  error: string | null;
  output: string | null;
  steps: RunStep[];
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
};

export type ChainSummary = Chain & {
  steps: { id: string; position: number; name: string }[];
  weight: number;
  runs: number;
  /** Share of settled runs that finished, 0..100; null before any run. */
  successRate: number | null;
  avgMs: number | null;
};

export type TreePhoto = { id: string; image_url: string; tree_name: string };

/** The table from chains_tool.sql hasn't been created yet. */
export const isMissingTable = (error: Pick<PostgrestError, "code"> | null | undefined) =>
  error?.code === "42P01" || error?.code === "PGRST205";

/**
 * Step 1 looks at the photo ("describe"); the last step's reply is the result
 * ("write", which Treendr parses as the profile); anything between is "text".
 */
export function kindFor(position: number, count: number): StepKind {
  if (position === 1) return "describe";
  if (position === count) return "write";
  return "text";
}

const STEP_SELECT =
  "id, chain_id, position, kind, name, system_prompt, user_prompt, temperature, max_tokens, model_id, fallback_model_id, updated_at, " +
  "model:llm_models!prompt_chain_steps_model_id_fkey(id, name, label, supports_vision, reasoning_effort, is_active, llm_providers(slug, name, base_url, auth_kind, api_key_env, is_active)), " +
  "fallback:llm_models!prompt_chain_steps_fallback_model_id_fkey(id, name, label, supports_vision, reasoning_effort, is_active, llm_providers(slug, name, base_url, auth_kind, api_key_env, is_active))";

export async function listChains(db: SupabaseClient): Promise<{ chains: ChainSummary[]; error: string | null; setupNeeded: boolean }> {
  const [{ data: chains, error }, { data: steps }, { data: mix }, { data: runs, error: runError }] = await Promise.all([
    db.from("prompt_chains").select("*").order("created_at").returns<Chain[]>(),
    db.from("prompt_chain_steps").select("id, chain_id, position, name").order("position").returns<{ id: string; chain_id: string; position: number; name: string }[]>(),
    db.from("prompt_chain_mix").select("chain_id, weight").returns<{ chain_id: string; weight: number }[]>(),
    db.from("prompt_chain_runs").select("chain_id, status, duration_ms").limit(5000).returns<{ chain_id: string | null; status: string; duration_ms: number | null }[]>(),
  ]);
  if (error) return { chains: [], error: error.message, setupNeeded: isMissingTable(error) };

  const runCount = new Map<string, number>();
  for (const r of runs ?? []) if (r.chain_id) runCount.set(r.chain_id, (runCount.get(r.chain_id) ?? 0) + 1);
  const tally = new Map<string, { ok: number; bad: number; ms: number[] }>();
  for (const r of runs ?? []) {
    if (!r.chain_id) continue;
    const t = tally.get(r.chain_id) ?? { ok: 0, bad: 0, ms: [] };
    if (r.status === "succeeded") {
      t.ok++;
      if (typeof r.duration_ms === "number") t.ms.push(r.duration_ms);
    } else if (r.status === "failed") t.bad++;
    tally.set(r.chain_id, t);
  }
  const rateOf = (id: string) => {
    const t = tally.get(id);
    return t && t.ok + t.bad ? Math.round((t.ok / (t.ok + t.bad)) * 100) : null;
  };
  const avgOf = (id: string) => {
    const ms = tally.get(id)?.ms ?? [];
    return ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null;
  };
  const weight = new Map((mix ?? []).map((m) => [m.chain_id, m.weight]));

  return {
    chains: (chains ?? []).map((c) => ({
      ...c,
      steps: (steps ?? []).filter((s) => s.chain_id === c.id).map(({ id, position, name }) => ({ id, position, name })),
      weight: weight.get(c.id) ?? 0,
      runs: runCount.get(c.id) ?? 0,
      successRate: rateOf(c.id),
      avgMs: avgOf(c.id),
    })),
    error: null,
    setupNeeded: isMissingTable(runError),
  };
}

/** The share of new Treendr uploads this chain gets, from the mix weights. */
export function shareOf(chain: { id: string; weight: number; is_active: boolean }, all: { id: string; weight: number; is_active: boolean }[]) {
  const total = all.reduce((s, c) => s + (c.is_active ? c.weight : 0), 0);
  if (!chain.is_active || !total) return 0;
  return Math.round((chain.weight / total) * 100);
}

export async function getChain(db: SupabaseClient, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data: chain }, { data: steps }, { data: mix }] = await Promise.all([
    db.from("prompt_chains").select("*").eq("id", id).maybeSingle<Chain>(),
    db.from("prompt_chain_steps").select(STEP_SELECT).eq("chain_id", id).order("position"),
    db.from("prompt_chain_mix").select("weight").eq("chain_id", id).maybeSingle<{ weight: number }>(),
  ]);
  if (!chain) return null;
  return { chain, steps: (steps ?? []) as unknown as Step[], weight: mix?.weight ?? 0 };
}

export async function getStep(db: SupabaseClient, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from("prompt_chain_steps").select(STEP_SELECT).eq("id", id).maybeSingle();
  return (data as unknown as Step | null) ?? null;
}

/** Models a step can use: active, on an active provider. */
export async function listModels(db: SupabaseClient): Promise<ModelRow[]> {
  const { data } = await db
    .from("llm_models")
    .select("id, name, label, supports_vision, reasoning_effort, is_active, llm_providers(slug, name, base_url, auth_kind, api_key_env, is_active)")
    .eq("is_active", true)
    .order("name")
    .returns<ModelRow[]>();
  return (data ?? []).filter((m) => m.llm_providers?.is_active);
}

export const modelLabel = (m: ModelRow | null | undefined) =>
  m ? `${m.label ?? m.name}${m.llm_providers ? ` · ${m.llm_providers.name}` : ""}` : "App default";

export async function listRuns(db: SupabaseClient, chainId: string, limit = 60) {
  const { data, error } = await db
    .from("prompt_chain_runs")
    .select("*")
    .eq("chain_id", chainId)
    .order("started_at", { ascending: false })
    .limit(limit)
    .returns<Run[]>();
  return { runs: data ?? [], missing: isMissingTable(error), error: error && !isMissingTable(error) ? error.message : null };
}

export async function getRun(db: SupabaseClient, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from("prompt_chain_runs").select("*").eq("id", id).maybeSingle<Run>();
  return data ?? null;
}

/** Recent tree photos from Treendr, to run a chain on without uploading. */
export async function listTreePhotos(db: SupabaseClient, limit = 12): Promise<TreePhoto[]> {
  const { data } = await db
    .from("images")
    .select("id, image_url, tree_name")
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<TreePhoto[]>();
  return data ?? [];
}

/**
 * Puts a chain's steps in the given order (positions 1..n) and sets each
 * step's kind from its new place. Two passes, because (chain_id, position)
 * is unique: park every step above 1000 first, then number them.
 */
export async function setOrder(db: SupabaseClient, chainId: string, ids: string[]): Promise<string | null> {
  // Park above whatever positions exist now (a failed earlier pass may have left some parked).
  const { data: top } = await db.from("prompt_chain_steps").select("position").eq("chain_id", chainId).order("position", { ascending: false }).limit(1).maybeSingle<{ position: number }>();
  const park = Math.max(1000, top?.position ?? 0) + 1;
  for (const [i, id] of ids.entries()) {
    const { error } = await db.from("prompt_chain_steps").update({ position: park + i }).eq("id", id).eq("chain_id", chainId);
    if (error) return error.message;
  }
  for (const [i, id] of ids.entries()) {
    const { error } = await db
      .from("prompt_chain_steps")
      .update({ position: i + 1, kind: kindFor(i + 1, ids.length), updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("chain_id", chainId);
    if (error) return error.message;
  }
  return null;
}

/** Closes gaps after a delete and refreshes the kinds. */
export async function renumber(db: SupabaseClient, chainId: string) {
  const { data } = await db.from("prompt_chain_steps").select("id").eq("chain_id", chainId).order("position").returns<{ id: string }[]>();
  return setOrder(db, chainId, (data ?? []).map((s) => s.id));
}

export function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "chain"
  );
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });

export const fmtSeconds = (ms: number | null | undefined) => (ms == null ? "" : `${(ms / 1000).toFixed(1)}s`);
