import "server-only";
import { getVercelOidcToken } from "@vercel/oidc";
import OpenAI from "openai";
import type { ModelRow, Step } from "./chains";
import type { Recorder } from "./observability";

/**
 * Runs one step of a chain against an OpenAI-compatible Chat Completions API,
 * the same way Treendr does: Vercel AI Gateway (authenticated with the
 * deployment's OIDC token, no key), Google's Gemini API, or a local Ollama.
 *
 * Which provider: LLM_PROVIDER in the environment wins (local development);
 * otherwise the step's model from the database; otherwise the environment's
 * default (Gemini when GEMINI_API_KEY is set, AI Gateway on Vercel).
 */

export class ChainError extends Error {}

export type Provider = {
  slug: string;
  client: OpenAI;
  model: string;
  /** Tried once when the main model is overloaded (503) or rate limited (429). */
  fallback?: string;
  reasoningEffort: (kind: Step["kind"]) => string | null;
  streamUsage: boolean;
};

export type ImageInput = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };

/** Treendr's dating-profile prompts, for chains that use {{prompts}}. */
export const PROFILE_PROMPTS = [
  "My most irrational fear",
  "I'm looking for",
  "Two truths and a lie",
  "My simple pleasures",
  "Dating me is like",
  "I'll fall for you if",
  "Typical Sunday",
  "My love language is",
  "Green flags I look for",
  "We'll get along if",
  "My toxic trait is",
  "The key to my heart is",
  "I'm weirdly attracted to",
  "I won't shut up about",
  "Don't hate me if I",
  "A shower thought I recently had",
];

/** Fills {{input}}, {{notes}}, {{spot}} and {{prompts}} in a prompt template. Unknown names are left as they are. */
export function fill(template: string, vars: Record<string, string>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => (key in vars ? vars[key] : match));
}

const gentleEffort = (kind: Step["kind"]) => (kind === "describe" ? "low" : "medium");

function envProvider(): Provider | null {
  const name = (
    process.env.LLM_PROVIDER ?? (process.env.GEMINI_API_KEY ? "gemini" : process.env.VERCEL ? "gateway" : "")
  ).toLowerCase();

  if (name === "gateway") {
    return {
      slug: "gateway",
      client: new OpenAI({
        apiKey: process.env.AI_GATEWAY_API_KEY ?? (() => getVercelOidcToken()),
        baseURL: "https://ai-gateway.vercel.sh/v1",
      }),
      model: process.env.AI_GATEWAY_MODEL ?? "google/gemini-3.8-flash",
      fallback: process.env.AI_GATEWAY_FALLBACK_MODEL ?? "google/gemini-3.5-flash-lite",
      reasoningEffort: gentleEffort,
      streamUsage: true,
    };
  }
  if (name === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;
    return {
      slug: "gemini",
      client: new OpenAI({ apiKey, baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/" }),
      model: process.env.GEMINI_MODEL ?? "gemini-3.8-flash",
      fallback: process.env.GEMINI_FALLBACK_MODEL ?? "gemini-3.5-flash-lite",
      reasoningEffort: gentleEffort,
      streamUsage: false,
    };
  }
  if (name === "ollama") {
    return {
      slug: "ollama",
      client: new OpenAI({ apiKey: "ollama", baseURL: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1" }),
      model: process.env.OLLAMA_VISION_MODEL ?? "qwen2.5vl:7b",
      reasoningEffort: () => null,
      streamUsage: false,
    };
  }
  return null;
}

/** A provider from the step's llm_models / llm_providers rows. */
function fromModel(model: ModelRow, fallback: ModelRow | null): Provider {
  const p = model.llm_providers!;
  let apiKey: string | (() => Promise<string>);
  if (p.auth_kind === "oidc") {
    apiKey = process.env.AI_GATEWAY_API_KEY ?? (() => getVercelOidcToken());
  } else if (p.auth_kind === "api_key") {
    const key = p.api_key_env ? process.env[p.api_key_env] : undefined;
    if (!key) {
      throw new ChainError(
        `The model ${model.label ?? model.name} needs the ${p.api_key_env ?? "API key"} environment variable, which isn't set on this server.`,
      );
    }
    apiKey = key;
  } else {
    apiKey = "none"; // required by the client, ignored by the server
  }
  return {
    slug: p.slug,
    client: new OpenAI({ apiKey, baseURL: p.base_url }),
    model: model.name,
    fallback: fallback && fallback.llm_providers?.slug === p.slug ? fallback.name : undefined,
    reasoningEffort: (kind) => {
      if (model.reasoning_effort && model.reasoning_effort !== "none") return model.reasoning_effort;
      if (p.slug === "gateway" || p.slug === "gemini") return gentleEffort(kind);
      return null;
    },
    streamUsage: p.slug === "gateway",
  };
}

/** The provider a step runs on. Throws a ChainError that names what's missing. */
export function providerFor(step: Pick<Step, "model" | "fallback">): Provider {
  const usable = (m: ModelRow | null) => (m && m.is_active && m.llm_providers?.is_active ? m : null);
  const model = usable(step.model);
  const fromDb = !process.env.LLM_PROVIDER && model ? fromModel(model, usable(step.fallback)) : null;
  const p = fromDb ?? envProvider();
  if (!p) {
    throw new ChainError(
      "No AI provider is configured. Give this step a model, or set LLM_PROVIDER (ollama, gemini or gateway) on the server.",
    );
  }
  return p;
}

type Messages = OpenAI.Chat.Completions.ChatCompletionMessageParam[];

/** The messages as sent, with image bytes replaced by a marker. */
function sanitize(messages: Messages) {
  return messages.map((m) =>
    Array.isArray(m.content)
      ? { ...m, content: m.content.map((part) => (part.type === "image_url" ? { type: "image_url", image_url: "[image]" } : part)) }
      : m,
  );
}

const errorText = (error: unknown) =>
  error instanceof OpenAI.APIError
    ? `${error.status ?? ""} ${error.message}`.trim()
    : error instanceof Error
      ? error.message
      : String(error);

/** Turns provider and network failures into messages fit for the screen. */
function explain(error: unknown, p: Provider, model: string): never {
  if (error instanceof ChainError) throw error;
  if (error instanceof OpenAI.APIConnectionError) {
    throw new ChainError(
      p.slug === "ollama" ? "Can't reach Ollama. Is `ollama serve` running?" : `Couldn't reach ${p.slug}. Try again in a moment.`,
    );
  }
  if (error instanceof OpenAI.APIError) {
    if ([401, 402, 403].includes(error.status ?? 0)) {
      console.error(`${p.slug} refused the request`, error.status, error.message);
      // The provider's own words usually say exactly what's missing (a key, credits, a card on file).
      const why = error.message.replace(/\s*Please visit \S+/i, "").replace(/^\d{3}\s*/, "").trim();
      throw new ChainError(`${p.slug} refused the request (${error.status}): ${why || "check its key or credits"}.`);
    }
    if (error.status === 429 || error.status === 503) throw new ChainError(`${model} is overloaded right now. Try again in a minute.`);
    if (error.status === 404) throw new ChainError(`${p.slug} doesn't know the model "${model}". Pick another model for this step.`);
    throw new ChainError(`${model} returned an error: ${error.message}`);
  }
  throw error;
}

export type StepCall = {
  stepId: string;
  stepKind: Step["kind"];
  systemPrompt: string;
  userPrompt: string;
  /** Step 1 sees the photo. */
  image?: ImageInput;
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  recorder?: Recorder;
  requestId?: string | null;
};

export type StepResult = { text: string; model: string; latencyMs: number };

/** Runs one step, streaming its reply through onDelta, and logs the call. */
export async function runStep(p: Provider, call: StepCall): Promise<StepResult> {
  const messages: Messages = [
    { role: "system", content: call.systemPrompt },
    call.image
      ? {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${call.image.mediaType};base64,${call.image.data}` } },
            { type: "text", text: call.userPrompt },
          ],
        }
      : { role: "user", content: call.userPrompt },
  ];
  const effort = p.reasoningEffort(call.stepKind);

  const attempt = async (model: string): Promise<StepResult> => {
    const startedAt = Date.now();
    let text = "";
    let finishReason: string | null = null;
    let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
    const log = (extra: Record<string, unknown>) =>
      call.recorder?.response(call.requestId ?? null, {
        stepId: call.stepId,
        stepKind: call.stepKind,
        provider: p.slug,
        model,
        messages: sanitize(messages),
        latencyMs: Date.now() - startedAt,
        status: "ok",
        ...extra,
      }) ?? Promise.resolve();

    try {
      const stream = await p.client.chat.completions.create(
        {
          model,
          stream: true,
          temperature: call.temperature,
          max_completion_tokens: call.maxTokens,
          messages,
          ...(p.streamUsage ? { stream_options: { include_usage: true } } : {}),
          ...(effort ? { reasoning_effort: effort as "low" | "medium" | "high" } : {}),
        },
        { signal: call.signal },
      );
      for await (const chunk of stream) {
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices[0];
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        const delta = choice?.delta?.content;
        if (!delta) continue;
        text += delta;
        call.onDelta?.(delta);
      }
    } catch (error) {
      await log({ response: text || null, status: "error", error: errorText(error) });
      throw error;
    }
    await log({
      response: text,
      finishReason,
      promptTokens: usage?.prompt_tokens ?? null,
      completionTokens: usage?.completion_tokens ?? null,
    });
    return { text: text.trim(), model, latencyMs: Date.now() - startedAt };
  };

  try {
    try {
      return await attempt(p.model);
    } catch (error) {
      const busy = error instanceof OpenAI.APIError && (error.status === 503 || error.status === 429);
      if (!busy || !p.fallback || p.fallback === p.model) throw error;
      return await attempt(p.fallback);
    }
  } catch (error) {
    explain(error, p, p.model);
  }
}
