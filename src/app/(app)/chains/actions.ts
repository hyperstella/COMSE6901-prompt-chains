"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import { kindFor, renumber, setOrder, slugify } from "@/lib/chains";

/**
 * Every change to chains, steps and runs. Each action checks the caller is a
 * superadmin again (server actions can be called directly), validates like the
 * SQL constraints will, and sends database errors back in plain words.
 */

export type FormState = { error?: string } | undefined;
export type Result = { error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (fd: FormData, key: string) => {
  const value = fd.get(key);
  return typeof value === "string" ? value.trim() : "";
};

function explain(message: string) {
  if (/prompt_chain_steps_kind_check/.test(message)) {
    return "Chains with more than two steps need the database update in supabase/chains_tool.sql. Run it in the Supabase SQL editor, then try again.";
  }
  if (/prompt_chain_steps_chain_id_position_key/.test(message)) return "Two steps collided on the same position. Try again.";
  if (/duplicate key/i.test(message)) return "There's already a chain with that name.";
  if (/does not exist|schema cache/i.test(message)) {
    return "The database tables aren't there yet. Run supabase/observability.sql (Treendr) and supabase/chains_tool.sql (this app) in the Supabase SQL editor.";
  }
  return message;
}

// ------------------------------------------------------------------ chains

function chainFields(fd: FormData) {
  const name = text(fd, "name");
  const description = text(fd, "description");
  if (!name) return { error: "Give the chain a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  if (description.length > 500) return { error: "Keep the description under 500 characters." };
  return { name, description: description || null };
}

export async function createChain(_state: FormState, fd: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const fields = chainFields(fd);
  if ("error" in fields) return fields;

  // The slug is only for Treendr's logs; nobody types it.
  const base = slugify(fields.name);
  let slug = base;
  for (let n = 2; n < 50; n++) {
    const { data } = await db.from("prompt_chains").select("id").eq("slug", slug).maybeSingle();
    if (!data) break;
    slug = `${base}-${n}`;
  }

  const { data, error } = await db
    .from("prompt_chains")
    .insert({ slug, name: fields.name, description: fields.description, is_active: true })
    .select("id")
    .single();
  if (error) return { error: explain(error.message) };
  // Weight 0: Treendr won't pick it for new trees until an admin gives it a share.
  await db.from("prompt_chain_mix").insert({ chain_id: data.id, weight: 0 });
  revalidatePath("/");
  redirect(`/chains/${data.id}`);
}

/** Copies a chain and all its steps, so a variant can be tried next to the original. */
export async function duplicateChain(id: string): Promise<void> {
  const { db } = await requireSuperadmin();
  if (!UUID.test(id)) return;
  const [{ data: chain }, { data: steps }, { data: names }] = await Promise.all([
    db.from("prompt_chains").select("name, description").eq("id", id).maybeSingle<{ name: string; description: string | null }>(),
    db.from("prompt_chain_steps").select("position, kind, name, system_prompt, user_prompt, temperature, max_tokens, model_id, fallback_model_id").eq("chain_id", id).order("position"),
    db.from("prompt_chains").select("name, slug").returns<{ name: string; slug: string }[]>(),
  ]);
  if (!chain) return;
  const taken = new Set((names ?? []).flatMap((n) => [n.name, n.slug]));
  let name = `${chain.name} (copy)`.slice(0, 80);
  for (let n = 2; taken.has(name) && n < 50; n++) name = `${chain.name} (copy ${n})`.slice(0, 80);
  let slug = slugify(name);
  for (let n = 2; taken.has(slug) && n < 50; n++) slug = `${slugify(name)}-${n}`;

  const { data: made, error } = await db.from("prompt_chains").insert({ slug, name, description: chain.description, is_active: true }).select("id").single();
  if (error || !made) throw new Error(explain(error?.message ?? "The copy wasn't created."));
  if (steps?.length) {
    const { error: stepError } = await db.from("prompt_chain_steps").insert(steps.map((s) => ({ ...s, chain_id: made.id })));
    if (stepError) {
      await db.from("prompt_chains").delete().eq("id", made.id);
      throw new Error(explain(stepError.message));
    }
  }
  // Weight 0: a copy never writes real Treendr trees until an admin gives it a share.
  await db.from("prompt_chain_mix").insert({ chain_id: made.id, weight: 0 });
  revalidatePath("/");
  redirect(`/chains/${made.id}`);
}

export async function updateChain(id: string, _state: FormState, fd: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const fields = chainFields(fd);
  if ("error" in fields) return fields;
  const { error } = await db
    .from("prompt_chains")
    .update({ ...fields, is_active: fd.get("is_active") === "on", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: explain(error.message) };
  revalidatePath("/");
  revalidatePath(`/chains/${id}`);
  redirect(`/chains/${id}`);
}

export async function deleteChain(id: string): Promise<Result> {
  const { db } = await requireSuperadmin();
  // Steps, the mix row and this chain's results go with it (on delete cascade).
  const { error } = await db.from("prompt_chains").delete().eq("id", id);
  if (error) return { error: explain(error.message) };
  revalidatePath("/");
  redirect("/");
}

// ------------------------------------------------------------------- steps

function stepFields(fd: FormData) {
  const name = text(fd, "name");
  const system_prompt = text(fd, "system_prompt");
  const user_prompt = text(fd, "user_prompt");
  const model_id = text(fd, "model_id");
  const fallback_model_id = text(fd, "fallback_model_id");
  const temperature = Number(text(fd, "temperature") || "0.7");
  const max_tokens = Number(text(fd, "max_tokens") || "2000");

  if (!name) return { error: "Give the step a name." };
  if (name.length > 80) return { error: "Keep the step name under 80 characters." };
  if (!system_prompt) return { error: "Write the step's instructions (the system prompt)." };
  if (model_id && !UUID.test(model_id)) return { error: "Pick a model from the list." };
  if (fallback_model_id && !UUID.test(fallback_model_id)) return { error: "Pick a fallback model from the list." };
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) return { error: "Creativity goes from 0 to 2." };
  if (!Number.isInteger(max_tokens) || max_tokens < 1 || max_tokens > 32000) return { error: "Max length is a whole number from 1 to 32000 tokens." };

  return {
    name,
    system_prompt,
    user_prompt: user_prompt || null,
    model_id: model_id || null,
    fallback_model_id: fallback_model_id || null,
    temperature,
    max_tokens,
  };
}

export async function createStep(chainId: string, _state: FormState, fd: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const fields = stepFields(fd);
  if ("error" in fields) return fields;

  const { count } = await db.from("prompt_chain_steps").select("id", { count: "exact", head: true }).eq("chain_id", chainId);
  const position = (count ?? 0) + 1;
  const { error } = await db
    .from("prompt_chain_steps")
    .insert({ ...fields, chain_id: chainId, position, kind: kindFor(position, position) });
  if (error) return { error: explain(error.message) };
  // The step before it is no longer the last one.
  if (position > 1) {
    const renumberError = await renumber(db, chainId);
    if (renumberError) return { error: `The step was added, but the steps couldn't be renumbered: ${explain(renumberError)}` };
  }
  revalidatePath(`/chains/${chainId}`);
  redirect(`/chains/${chainId}`);
}

export async function updateStep(stepId: string, chainId: string, _state: FormState, fd: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const fields = stepFields(fd);
  if ("error" in fields) return fields;
  const { error } = await db
    .from("prompt_chain_steps")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", stepId)
    .eq("chain_id", chainId);
  if (error) return { error: explain(error.message) };
  revalidatePath(`/chains/${chainId}`);
  redirect(`/chains/${chainId}`);
}

export async function deleteStep(stepId: string, chainId: string): Promise<Result> {
  const { db } = await requireSuperadmin();
  const { error } = await db.from("prompt_chain_steps").delete().eq("id", stepId).eq("chain_id", chainId);
  if (error) return { error: explain(error.message) };
  const renumberError = await renumber(db, chainId);
  revalidatePath(`/chains/${chainId}`);
  return renumberError ? { error: explain(renumberError) } : {};
}

/** Swaps a step with its neighbour, then renumbers 1..n and refreshes the kinds. */
export async function moveStep(stepId: string, chainId: string, direction: "up" | "down"): Promise<Result> {
  const { db } = await requireSuperadmin();
  const { data } = await db.from("prompt_chain_steps").select("id").eq("chain_id", chainId).order("position").returns<{ id: string }[]>();
  const ids = (data ?? []).map((s) => s.id);
  const from = ids.indexOf(stepId);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ids.length) return {};
  [ids[from], ids[to]] = [ids[to], ids[from]];
  const error = await setOrder(db, chainId, ids);
  revalidatePath(`/chains/${chainId}`);
  return error ? { error: explain(error) } : {};
}

// -------------------------------------------------------------------- runs

export async function deleteRun(runId: string, chainId: string | null): Promise<Result> {
  const { db } = await requireSuperadmin();
  const { data } = await db.from("prompt_chain_runs").select("image_path").eq("id", runId).maybeSingle<{ image_path: string | null }>();
  const { error } = await db.from("prompt_chain_runs").delete().eq("id", runId);
  if (error) return { error: explain(error.message) };
  // Uploaded photos belong to the run; tree photos belong to Treendr.
  if (data?.image_path?.startsWith("chain-runs/")) await db.storage.from("captioned-images").remove([data.image_path]);
  if (chainId) {
    revalidatePath(`/chains/${chainId}`);
    revalidatePath(`/chains/${chainId}/results`);
  }
  return {};
}
