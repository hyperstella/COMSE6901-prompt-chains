import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Logs every chain run as a generation request and every model call inside it
 * as a response, the same rows Treendr writes (generation_requests and
 * llm_responses in supabase/observability.sql), so the admin panel's Requests
 * and Responses pages show runs from this tool too.
 *
 * Best effort by design: nothing here throws, and until the tables exist (or
 * accept kind 'chain') every call is a quiet no-op.
 */

export type ResponseLog = {
  stepId?: string | null;
  stepKind: string;
  provider: string;
  model: string;
  messages: unknown;
  response?: string | null;
  finishReason?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  latencyMs?: number | null;
  status: "ok" | "error";
  error?: string | null;
};

export type Recorder = {
  start(fields: {
    userId?: string | null;
    userEmail?: string | null;
    chainId?: string | null;
    spot?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<string | null>;
  response(requestId: string | null, log: ResponseLog): Promise<void>;
  finish(requestId: string | null, result: { status: "succeeded" | "failed"; error?: string | null }): Promise<void>;
};

const quiet = (error: { code?: string; message?: string } | null) =>
  error?.code === "42P01" || error?.code === "PGRST205" || /violates check constraint/.test(error?.message ?? "");

export function createRecorder(admin: SupabaseClient): Recorder {
  const startedAt = new Map<string, number>();

  return {
    async start(f) {
      try {
        const { data, error } = await admin
          .from("generation_requests")
          .insert({
            kind: "chain",
            user_id: f.userId ?? null,
            user_email: f.userEmail ?? null,
            chain_id: f.chainId ?? null,
            spot: f.spot ?? null,
            metadata: f.metadata ?? {},
          })
          .select("id")
          .single();
        if (error) {
          if (!quiet(error)) console.error("generation_requests insert failed", error.message);
          return null;
        }
        startedAt.set(data.id, Date.now());
        return data.id as string;
      } catch (error) {
        console.error("generation_requests insert failed", error);
        return null;
      }
    },

    async response(requestId, r) {
      if (!requestId) return;
      try {
        const { error } = await admin.from("llm_responses").insert({
          request_id: requestId,
          step_id: r.stepId ?? null,
          step_kind: r.stepKind,
          provider: r.provider,
          model: r.model,
          messages: r.messages ?? [],
          response: r.response ?? null,
          finish_reason: r.finishReason ?? null,
          prompt_tokens: r.promptTokens ?? null,
          completion_tokens: r.completionTokens ?? null,
          latency_ms: r.latencyMs ?? null,
          status: r.status,
          error: r.error ?? null,
        });
        if (error && !quiet(error)) console.error("llm_responses insert failed", error.message);
      } catch (error) {
        console.error("llm_responses insert failed", error);
      }
    },

    async finish(requestId, result) {
      if (!requestId) return;
      try {
        const t0 = startedAt.get(requestId);
        const { error } = await admin
          .from("generation_requests")
          .update({
            status: result.status,
            error: result.error ?? null,
            finished_at: new Date().toISOString(),
            duration_ms: t0 ? Date.now() - t0 : null,
          })
          .eq("id", requestId);
        if (error && !quiet(error)) console.error("generation_requests update failed", error.message);
        startedAt.delete(requestId);
      } catch (error) {
        console.error("generation_requests update failed", error);
      }
    },
  };
}
