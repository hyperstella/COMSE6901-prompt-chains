import { type NextRequest } from "next/server";
import { getSuperadmin } from "@/lib/auth";
import { getChain, isMissingTable } from "@/lib/chains";
import { ChainError, fill, PROFILE_PROMPTS, providerFor, runStep, type ImageInput } from "@/lib/llm";
import { createRecorder } from "@/lib/observability";
import type { RunEvent, RunStep } from "@/lib/types";

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
type MediaType = keyof typeof TYPES;

/** Treendr's step 1 answers with one of these instead of notes when a photo won't do. */
const SENTINELS: Record<string, string> = {
  NO_TREE: "it couldn't find a tree in this photo",
  NOT_SUITABLE: "it says this photo isn't suitable",
};

const fail = (status: number, message: string) => Response.json({ error: message }, { status });

/**
 * Runs a prompt chain on one photo and streams progress back as newline-
 * delimited JSON (see RunEvent). Step 1 sees the photo; every later step gets
 * the previous step's reply as {{input}}. The run is saved to prompt_chain_runs
 * as it goes, so it shows up under the chain's results even if it fails.
 */
export async function POST(request: NextRequest) {
  // Server Actions get an Origin check from Next.js; route handlers don't.
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return fail(403, "Cross-site request refused.");

  const who = await getSuperadmin();
  if (who.reason === "signed_out") return fail(401, "Sign in first.");
  if (who.reason === "not_admin") return fail(403, "Only Treendr admins can run chains.");
  const { db, user } = who;

  const form = await request.formData().catch(() => null);
  if (!form) return fail(400, "That request had no form data.");
  const chainId = String(form.get("chain_id") ?? "");
  const spot = String(form.get("spot") ?? "").trim().slice(0, 60);
  const file = form.get("image");
  const existingUrl = String(form.get("image_url") ?? "");

  const loaded = await getChain(db, chainId);
  if (!loaded) return fail(404, "That chain doesn't exist any more.");
  const { chain, steps } = loaded;
  if (!steps.length) return fail(400, "This chain has no steps yet. Add a step, then run it.");
  const first = steps[0];
  if (first.model && !first.model.supports_vision) {
    return fail(400, `Step 1 looks at the photo, but its model (${first.model.label ?? first.model.name}) can't see images. Give step 1 a model that can.`);
  }

  // The photo: a fresh upload, or one of Treendr's tree photos.
  let bytes: Buffer;
  let mediaType: MediaType;
  let imageUrl: string;
  let imagePath: string | null = null;
  const storageBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/captioned-images/`;
  if (file instanceof File && file.size > 0) {
    const ext = TYPES[file.type as MediaType];
    if (!ext) return fail(415, "Photos must be JPEG, PNG or WebP.");
    if (file.size > MAX_BYTES) return fail(413, "Photos must be 4 MB or smaller.");
    bytes = Buffer.from(await file.arrayBuffer());
    mediaType = file.type as MediaType;
    imagePath = `chain-runs/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from("captioned-images").upload(imagePath, bytes, { contentType: mediaType, cacheControl: "31536000" });
    if (error) return fail(500, `Couldn't store the photo: ${error.message}`);
    imageUrl = db.storage.from("captioned-images").getPublicUrl(imagePath).data.publicUrl;
  } else if (existingUrl.startsWith(storageBase)) {
    const res = await fetch(existingUrl);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!res.ok || !(type in TYPES)) return fail(400, "Couldn't load that tree photo.");
    bytes = Buffer.from(await res.arrayBuffer());
    mediaType = type as MediaType;
    imageUrl = existingUrl;
  } else {
    return fail(400, "Pick a photo first.");
  }

  const { data: runRow, error: runError } = await db
    .from("prompt_chain_runs")
    .insert({
      chain_id: chain.id,
      chain_name: chain.name,
      user_id: user.id,
      user_email: user.email ?? null,
      image_path: imagePath,
      image_url: imageUrl,
      spot: spot || null,
    })
    .select("id")
    .single();
  if (runError) {
    return fail(
      500,
      isMissingTable(runError)
        ? "The prompt_chain_runs table doesn't exist yet. Run supabase/chains_tool.sql in the Supabase SQL editor."
        : runError.message,
    );
  }
  const runId = runRow.id as string;

  const recorder = createRecorder(db);
  const requestId = await recorder.start({
    userId: user.id,
    userEmail: user.email ?? null,
    chainId: chain.id,
    spot: spot || null,
    metadata: { run_id: runId, chain: chain.slug, photo: imagePath ? "upload" : "tree", steps: steps.length },
  });

  const image: ImageInput = { data: bytes.toString("base64"), mediaType };
  const encoder = new TextEncoder();
  const startedAt = Date.now();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: RunEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const finished: RunStep[] = [];
      let input = "";
      const save = (fields: Record<string, unknown>) =>
        db
          .from("prompt_chain_runs")
          .update({ ...fields, steps: finished, finished_at: new Date().toISOString(), duration_ms: Date.now() - startedAt })
          .eq("id", runId);

      try {
        send({ type: "run", id: runId });
        for (const [i, step] of steps.entries()) {
          const p = providerFor(step);
          send({ type: "step", position: step.position, name: step.name, model: p.model });
          const vars = { input, notes: input, spot: spot || "somewhere on campus", prompts: PROFILE_PROMPTS.join("; ") };
          const result = await runStep(p, {
            stepId: step.id,
            stepKind: step.kind,
            systemPrompt: fill(step.system_prompt, vars),
            userPrompt: fill(step.user_prompt?.trim() || (i === 0 ? "Describe this photo." : "{{input}}"), vars),
            image: i === 0 ? image : undefined,
            temperature: step.temperature,
            maxTokens: step.max_tokens,
            signal: request.signal,
            onDelta: (text) => send({ type: "delta", position: step.position, text }),
            recorder,
            requestId,
          });
          finished.push({ position: step.position, name: step.name, model: result.model, output: result.text, latency_ms: result.latencyMs, status: "ok" });
          send({ type: "step_done", position: step.position, output: result.text, latencyMs: result.latencyMs, model: result.model });

          const word = result.text.split(/\s+/)[0] ?? "";
          if (result.text.length < 40 && Object.hasOwn(SENTINELS, word)) {
            throw new ChainError(`Step ${step.position} stopped the chain: ${SENTINELS[word]} (it replied ${word}).`);
          }
          if (!result.text) throw new ChainError(`Step ${step.position} replied with nothing, so the chain stopped.`);
          input = result.text;
        }

        await save({ status: "succeeded", output: input });
        await recorder.finish(requestId, { status: "succeeded" });
        send({ type: "done", id: runId, output: input });
      } catch (error) {
        const message = error instanceof ChainError ? error.message : "Something went wrong running this chain. Please try again.";
        const detail = request.signal.aborted
          ? "Cancelled: the page was closed before the run finished."
          : error instanceof ChainError
            ? message
            : `${message} (${error instanceof Error ? error.message : String(error)})`;
        if (!request.signal.aborted) {
          console.error("chain run failed", error);
          send({ type: "error", message });
        }
        await save({ status: "failed", error: detail, output: input || null });
        await recorder.finish(requestId, { status: "failed", error: detail });
      } finally {
        try {
          controller.close();
        } catch {
          // the client already left
        }
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
