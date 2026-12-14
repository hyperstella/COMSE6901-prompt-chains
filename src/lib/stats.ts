import type { Run } from "./chains";

export type StepStat = { position: number; name: string; avgMs: number; runs: number; share: number };

export type ChainStats = {
  total: number;
  finished: number;
  failed: number;
  /** Share of finished-or-failed runs that finished, 0..100; null with no runs. */
  successRate: number | null;
  avgMs: number | null;
  fastestMs: number | null;
  slowestMs: number | null;
  lastAt: string | null;
  lastError: string | null;
  steps: StepStat[];
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Summarises a chain's saved runs: how often it finishes, how long it takes, and which step takes the time. */
export function chainStats(runs: Pick<Run, "status" | "duration_ms" | "started_at" | "error" | "steps">[]): ChainStats {
  const finished = runs.filter((r) => r.status === "succeeded");
  const failed = runs.filter((r) => r.status === "failed");
  const settled = finished.length + failed.length;
  const times = finished.map((r) => r.duration_ms).filter((n): n is number => typeof n === "number");

  // Per step, from finished runs only, keyed by place in the chain.
  const by = new Map<number, { name: string; ms: number[] }>();
  for (const r of finished)
    for (const s of r.steps ?? []) {
      if (s.status !== "ok" || typeof s.latency_ms !== "number") continue;
      const e = by.get(s.position) ?? { name: s.name, ms: [] };
      e.name = e.ms.length ? e.name : s.name; // runs come newest first: keep the newest name
      e.ms.push(s.latency_ms);
      by.set(s.position, e);
    }
  const steps = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([position, e]) => ({ position, name: e.name, avgMs: mean(e.ms) ?? 0, runs: e.ms.length, share: 0 }));
  const sum = steps.reduce((a, s) => a + s.avgMs, 0);
  for (const s of steps) s.share = sum ? Math.round((s.avgMs / sum) * 100) : 0;

  return {
    total: runs.length,
    finished: finished.length,
    failed: failed.length,
    successRate: settled ? Math.round((finished.length / settled) * 100) : null,
    avgMs: mean(times),
    fastestMs: times.length ? Math.min(...times) : null,
    slowestMs: times.length ? Math.max(...times) : null,
    lastAt: runs[0]?.started_at ?? null,
    lastError: failed[0]?.error ?? null,
    steps,
  };
}
