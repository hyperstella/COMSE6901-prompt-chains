"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "@/lib/types";
import ResultView from "./ResultView";

type ChainInfo = { id: string; name: string; steps: { position: number; name: string }[] };
type Photo = { id: string; image_url: string; tree_name: string };
type Status = "waiting" | "writing" | "done" | "failed";
type StepState = { text: string; status: Status; model?: string; ms?: number };
type Side = {
  phase: "idle" | "running" | "done" | "error";
  steps: Record<number, StepState>;
  runId: string | null;
  output: string | null;
  error: string | null;
  ms: number | null;
};

const EMPTY: Side = { phase: "idle", steps: {}, runId: null, output: null, error: null, ms: null };
const secs = (ms: number | null | undefined) => (ms == null ? "" : `${(ms / 1000).toFixed(1)}s`);
const words = (s: string | null) => (s ? s.trim().split(/\s+/).filter(Boolean).length : 0);

/** Runs two chains on the same photo at once and shows them next to each other. */
export default function CompareChains({ chains, photos, initialA, initialB }: { chains: ChainInfo[]; photos: Photo[]; initialA?: string; initialB?: string }) {
  const runnable = chains.filter((c) => c.steps.length > 0);
  const [a, setA] = useState(runnable.find((c) => c.id === initialA)?.id ?? runnable[0]?.id ?? "");
  const [b, setB] = useState(runnable.find((c) => c.id === initialB)?.id ?? runnable.find((c) => c.id !== (initialA ?? runnable[0]?.id))?.id ?? "");
  const [photo, setPhoto] = useState<Photo | null>(photos[0] ?? null);
  const [spot, setSpot] = useState("");
  const [left, setLeft] = useState<Side>(EMPTY);
  const [right, setRight] = useState<Side>(EMPTY);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const running = left.phase === "running" || right.phase === "running";
  const bothDone = left.phase === "done" && right.phase === "done";
  const chainOf = (id: string) => chains.find((c) => c.id === id);

  const runOne = async (chainId: string, set: React.Dispatch<React.SetStateAction<Side>>, signal: AbortSignal) => {
    const chain = chainOf(chainId)!;
    const started = performance.now();
    set({ ...EMPTY, phase: "running", steps: Object.fromEntries(chain.steps.map((s) => [s.position, { text: "", status: "waiting" as Status }])) });
    const patch = (position: number, change: Partial<StepState>) =>
      set((s) => ({ ...s, steps: { ...s.steps, [position]: { ...(s.steps[position] ?? { text: "", status: "waiting" }), ...change } } }));
    let position: number | null = null;
    try {
      const form = new FormData();
      form.append("chain_id", chainId);
      form.append("spot", spot.trim());
      form.append("image_url", photo!.image_url);
      const res = await fetch("/api/run", { method: "POST", body: form, signal });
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
          if (event.type === "run") set((s) => ({ ...s, runId: event.id }));
          else if (event.type === "step") {
            position = event.position;
            patch(event.position, { status: "writing", model: event.model, text: "" });
          } else if (event.type === "delta") {
            set((s) => {
              const cur = s.steps[event.position] ?? { text: "", status: "writing" as Status };
              return { ...s, steps: { ...s.steps, [event.position]: { ...cur, text: cur.text + event.text } } };
            });
          } else if (event.type === "step_done") {
            patch(event.position, { status: "done", text: event.output, ms: event.latencyMs, model: event.model });
          } else if (event.type === "done") {
            finished = true;
            set((s) => ({ ...s, phase: "done", runId: event.id, output: event.output, ms: performance.now() - started }));
          } else if (event.type === "error") throw new Error(event.message);
        }
      }
      if (!finished) throw new Error("The run stopped before it finished.");
    } catch (e) {
      if (signal.aborted) return;
      if (position != null) patch(position, { status: "failed" });
      set((s) => ({ ...s, phase: "error", error: e instanceof Error ? e.message : "The run failed." }));
    }
  };

  const run = () => {
    if (running || !photo || !a || !b) return;
    const controller = new AbortController();
    abortRef.current = controller;
    void runOne(a, setLeft, controller.signal);
    void runOne(b, setRight, controller.signal);
  };

  if (runnable.length === 0) return <p className="muted">No chain has steps yet. Give a chain a step or two first.</p>;

  const picker = (label: string, value: string, set: (v: string) => void) => (
    <label className="block">
      <span className="label">{label}</span>
      <select className="field mt-2" value={value} disabled={running} onChange={(e) => set(e.target.value)}>
        {runnable.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} · {c.steps.length} step{c.steps.length === 1 ? "" : "s"}
          </option>
        ))}
      </select>
    </label>
  );

  const column = (tag: "A" | "B", chainId: string, side: Side) => {
    const chain = chainOf(chainId);
    if (!chain) return null;
    return (
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`pill ${tag === "A" ? "pill-accent" : "pill-like"}`}>{tag}</span>
          <h3 className="text-xl font-semibold">{chain.name}</h3>
          <span className="muted ml-auto text-sm tabular-nums">
            {side.phase === "running" ? "running…" : side.phase === "done" ? `${secs(side.ms)} · ${words(side.output)} words` : side.phase === "error" ? "failed" : ""}
          </span>
        </div>
        {side.phase === "idle" && <p className="muted card p-5 text-sm">{chain.steps.map((s) => s.name).join(" → ")}</p>}
        {(side.phase === "done" || side.phase === "error") && (
          <div className={`card p-5 ${side.phase === "done" ? "border-like/40" : "border-warn/40"}`}>
            <p className={`eyebrow ${side.phase === "done" ? "text-like" : "text-warn"}`}>{side.phase === "done" ? "The result" : "Didn't finish"}</p>
            <div className="mt-3">{side.phase === "done" ? <ResultView output={side.output} /> : <p className="text-sm text-warn">{side.error}</p>}</div>
            {side.runId && side.phase === "done" && (
              <Link href={`/runs/${side.runId}`} className="muted mt-4 inline-block text-xs underline decoration-dotted underline-offset-4 hover:text-ink">
                Open this result
              </Link>
            )}
          </div>
        )}
        {side.phase !== "idle" &&
          chain.steps.map((s) => {
            const p = side.steps[s.position] ?? { text: "", status: "waiting" as Status };
            return (
              <details key={s.position} open={p.status === "writing" || side.phase === "running"} className={`card p-4 ${p.status === "waiting" ? "opacity-60" : ""}`}>
                <summary className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className="step-no !h-6 !w-6 !text-xs">{s.position}</span>
                  <span className="font-semibold">{s.name}</span>
                  <span className="muted mono ml-auto text-xs">
                    {p.status === "waiting" ? "waiting" : p.status === "writing" ? "writing…" : p.status === "failed" ? "failed" : `${secs(p.ms)} · ${words(p.text)} words`}
                  </span>
                </summary>
                {p.status !== "waiting" && <div className={`prose-box mt-3 max-h-64 overflow-auto ${p.status === "writing" ? "caret" : ""}`}>{p.text || " "}</div>}
              </details>
            );
          })}
      </div>
    );
  };

  const faster = bothDone && left.ms != null && right.ms != null ? (left.ms <= right.ms ? "A" : "B") : null;

  return (
    <div className="space-y-8">
      <div className="card grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {picker("Chain A", a, setA)}
          {picker("Chain B", b, setB)}
          {a === b && <p className="muted text-xs">Same chain on both sides: that shows how much one chain varies from run to run.</p>}
          <label className="block">
            <span className="label">
              Where is it? <span className="muted font-normal">(optional)</span>
            </span>
            <input className="field mt-2" value={spot} maxLength={60} disabled={running} onChange={(e) => setSpot(e.target.value)} placeholder="outside Butler Library" />
          </label>
        </div>
        <div>
          <p className="label">One photo for both</p>
          {photo && <img src={photo.image_url} alt="" className="mt-2 aspect-[16/9] w-full rounded-2xl object-cover" />}
          <div className="mt-3 grid grid-cols-6 gap-2">
            {photos.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={running}
                aria-label={`Use the photo of ${p.tree_name}`}
                aria-pressed={photo?.id === p.id}
                onClick={() => setPhoto(p)}
                className={`overflow-hidden rounded-xl ring-2 ring-offset-2 ring-offset-surface ${photo?.id === p.id ? "ring-accent" : "ring-transparent"}`}
              >
                <img src={p.image_url} alt="" className="aspect-square w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={run} disabled={running || !photo} className="btn btn-like w-full lg:col-span-2">
          {running ? "Running both…" : left.phase === "idle" ? "Run both chains" : "Run both again"}
        </button>
      </div>

      {bothDone && (
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 border-ok/40 p-4 text-sm">
          <p>
            <b>Both finished.</b> {faster} was faster by {secs(Math.abs((left.ms ?? 0) - (right.ms ?? 0)))}. A wrote {words(left.output)} words, B wrote {words(right.output)}.
          </p>
          {left.runId && right.runId && (
            <Link href={`/compare/runs?a=${left.runId}&b=${right.runId}`} className="btn btn-primary btn-sm ml-auto">
              Keep this comparison
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {column("A", a, left)}
        {column("B", b, right)}
      </div>
    </div>
  );
}
