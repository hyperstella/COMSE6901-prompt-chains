"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { asProfile } from "@/lib/types";
import type { RunEvent } from "@/lib/types";
import ResultView from "./ResultView";

type StepInfo = { position: number; name: string };
type Photo = { id: string; image_url: string; tree_name: string };
type Status = "waiting" | "writing" | "done" | "failed";
type Progress = Record<number, { text: string; status: Status; model?: string; ms?: number }>;
type Phase = "idle" | "running" | "done" | "error";

const MAX_EDGE = 1568; // plenty for vision models, small enough to upload fast

/** Downscale in the browser so uploads stay small and fast. */
async function prepare(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't process images.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.87));
  if (!blob) throw new Error("Couldn't read that image.");
  return blob;
}

/**
 * "Try it": pick a photo, press Run, and watch every step write its reply in
 * turn. The run streams from POST /api/run and is saved as a result.
 */
export default function RunChain({ chainId, steps, photos }: { chainId: string; steps: StepInfo[]; photos: Photo[] }) {
  const [tree, setTree] = useState<Photo | null>(photos[0] ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [spot, setSpot] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<Progress>({});
  const [runId, setRunId] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const running = phase === "running";
  const chosen = preview ?? tree?.image_url ?? null;

  useEffect(() => () => abortRef.current?.abort(), []);

  // The finished card appears at the end; bring it into view.
  useEffect(() => {
    if (phase === "done") resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("That's not a photo. Try a JPEG, PNG or WebP.");
      return;
    }
    setError(null);
    setFile(f);
    setTree(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
  };

  const pickTree = (p: Photo) => {
    setTree(p);
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const patch = (position: number, change: Partial<Progress[number]>) =>
    setProgress((p) => ({ ...p, [position]: { ...(p[position] ?? { text: "", status: "waiting" }), ...change } }));

  const run = async () => {
    if (running || (!file && !tree) || steps.length === 0) return;
    setError(null);
    setRunId(null);
    setOutput(null);
    setCurrent(null);
    setPhase("running");
    setProgress(Object.fromEntries(steps.map((s) => [s.position, { text: "", status: "waiting" as Status }])));
    const controller = new AbortController();
    abortRef.current = controller;
    let position: number | null = null;

    try {
      const form = new FormData();
      form.append("chain_id", chainId);
      form.append("spot", spot.trim());
      if (file) form.append("image", await prepare(file), "photo.jpg");
      else form.append("image_url", tree!.image_url);

      const res = await fetch("/api/run", { method: "POST", body: form, signal: controller.signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `The run failed (${res.status}).`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const raw of lines) {
          if (!raw.trim()) continue;
          const event = JSON.parse(raw) as RunEvent;
          if (event.type === "run") setRunId(event.id);
          else if (event.type === "step") {
            position = event.position;
            setCurrent(event.position);
            patch(event.position, { status: "writing", model: event.model, text: "" });
          } else if (event.type === "delta") {
            setProgress((p) => {
              const s = p[event.position] ?? { text: "", status: "writing" as Status };
              return { ...p, [event.position]: { ...s, text: s.text + event.text } };
            });
          } else if (event.type === "step_done") {
            patch(event.position, { status: "done", text: event.output, ms: event.latencyMs, model: event.model });
          } else if (event.type === "done") {
            finished = true;
            setRunId(event.id);
            setOutput(event.output);
            setCurrent(null);
            setPhase("done");
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      }
      if (!finished) throw new Error("The connection dropped before the run finished.");
    } catch (e) {
      if (controller.signal.aborted) return;
      if (position !== null) {
        setProgress((p) => (p[position!]?.status === "writing" ? { ...p, [position!]: { ...p[position!], status: "failed" } } : p));
      }
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setPhase("error");
    }
  };

  const total = steps.length;
  const stepLabel = (status: Status, ms?: number) =>
    status === "writing" ? "Writing…" : status === "done" ? `Done in ${((ms ?? 0) / 1000).toFixed(1)}s` : status === "failed" ? "Failed" : "Waiting";
  const pillTone = (status: Status) =>
    status === "writing" ? "pill-accent" : status === "done" ? "pill-ok" : status === "failed" ? "pill-warn" : "";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {/* ------------------------------------------------------- the photo */}
      <div className="card p-5">
        <p className="label">1. Pick a photo</p>
        <div className="mt-3 overflow-hidden rounded-xl bg-surface-2">
          {chosen ? (
            <img src={chosen} alt="" className="aspect-[4/3] w-full object-cover" />
          ) : (
            <div className="muted grid aspect-[4/3] place-items-center p-6 text-center text-sm">No photo chosen yet.</div>
          )}
        </div>

        {photos.length > 0 && (
          <>
            <p className="muted mt-4 text-xs">A tree already on Treendr:</p>
            <ul className="mt-2 grid grid-cols-6 gap-1.5">
              {photos.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => pickTree(p)}
                    disabled={running}
                    title={p.tree_name}
                    aria-label={`Use the photo of ${p.tree_name}`}
                    aria-pressed={tree?.id === p.id}
                    className={`block w-full overflow-hidden rounded-lg transition-transform hover:-translate-y-0.5 ${
                      tree?.id === p.id ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""
                    }`}
                  >
                    <img src={p.image_url} alt="" className="aspect-square w-full object-cover" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-quiet btn-sm" disabled={running} onClick={() => inputRef.current?.click()}>
            {file ? "Choose a different photo" : "Or upload a photo"}
          </button>
          {file && <span className="muted truncate text-xs">{file.name}</span>}
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
        </div>

        <label htmlFor="spot" className="label mt-5">
          2. Where is it? <span className="muted font-normal">(optional)</span>
        </label>
        <span className="hint">
          Fills <span className="mono">{"{{spot}}"}</span> in the prompts. For example: outside Butler Library.
        </span>
        <input id="spot" value={spot} onChange={(e) => setSpot(e.target.value)} maxLength={60} disabled={running} className="field mt-2" />

        <p className="label mt-5">3. Run</p>
        <button type="button" onClick={run} disabled={running || !chosen || total === 0} className="btn btn-like mt-2 w-full">
          {running ? `Running step ${current ?? 1} of ${total}…` : phase === "done" || phase === "error" ? "Run it again" : "Run the chain"}
        </button>
        {total === 0 && <p className="muted mt-2 text-xs">Add a step first.</p>}
        {error && (
          <p role="alert" className="mt-3 text-sm text-warn">
            {error}
          </p>
        )}
      </div>

      {/* ---------------------------------------------------- the steps */}
      <div className="space-y-3">
        {phase === "idle" && (
          <div className="card muted p-5 text-sm leading-relaxed">
            Each step&apos;s reply appears here as it&apos;s written, so you can see how the photo turns into the result. The run is saved
            under Results when it finishes.
          </div>
        )}
        {phase !== "idle" &&
          steps.map((s) => {
            const p = progress[s.position] ?? { text: "", status: "waiting" as Status };
            return (
              <div key={s.position} className={`card p-5 ${p.status === "waiting" ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="step-no !h-8 !w-8 !text-base">{s.position}</span>
                  <h3 className="font-semibold">{s.name}</h3>
                  <span className={`pill ${pillTone(p.status)}`}>{stepLabel(p.status, p.ms)}</span>
                  {p.model && <span className="muted mono ml-auto text-xs">{p.model}</span>}
                </div>
                {p.status !== "waiting" && (
                  <div className="mt-3">
                    <div className={`prose-box max-h-72 overflow-auto ${p.status === "writing" ? "caret" : ""}`}>{p.text || (p.status === "writing" ? " " : "")}</div>
                  </div>
                )}
              </div>
            );
          })}
        {phase === "done" && runId && output && (
          <div ref={resultRef} className="card scroll-mt-20 overflow-hidden border-like/40">
            <div className="grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              {chosen && <img src={chosen} alt="" className="aspect-square w-full object-cover sm:h-full" />}
              <div className="p-5">
                <p className="eyebrow text-like">{asProfile(output) ? "Its dating profile" : "The result"}</p>
                <div className="mt-3">
                  <ResultView output={output} />
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                  <Link href={`/runs/${runId}`} className="btn btn-primary btn-sm">
                    Open the result
                  </Link>
                  <span className="muted text-xs">Saved under this chain&apos;s results.</span>
                </div>
              </div>
            </div>
          </div>
        )}
        {phase === "error" && runId && (
          <p className="muted text-xs">
            The failed run was saved too:{" "}
            <Link href={`/runs/${runId}`} className="underline decoration-dotted underline-offset-4">
              see what it got to
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
}
