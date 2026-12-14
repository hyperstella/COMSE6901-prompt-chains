import { fmtDate, fmtSeconds } from "@/lib/chains";
import type { ChainStats } from "@/lib/stats";

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "ok" | "warn" }) {
  return (
    <div className="card p-4">
      <p className="eyebrow">{label}</p>
      <p className={`display mt-1 text-4xl ${tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : ""}`}>{value}</p>
      {note && <p className="muted mt-1 text-xs leading-relaxed">{note}</p>}
    </div>
  );
}

/** How a chain has done across its saved runs: four numbers, then where the time goes. */
export default function ChainStatsView({ stats }: { stats: ChainStats }) {
  if (stats.total === 0)
    return (
      <div className="card p-5">
        <p className="font-semibold">No numbers yet</p>
        <p className="muted mt-1 text-sm">Run this chain on a tree photo and its success rate and timings show up here.</p>
      </div>
    );
  const rate = stats.successRate;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="Runs" value={String(stats.total)} note={`${stats.finished} finished · ${stats.failed} failed`} />
        <Tile
          label="Finished"
          value={rate == null ? "–" : `${rate}%`}
          tone={rate == null ? undefined : rate >= 80 ? "ok" : "warn"}
          note={stats.lastError ? `Last failure: ${stats.lastError.slice(0, 70)}` : "No failed runs"}
        />
        <Tile
          label="Average time"
          value={fmtSeconds(stats.avgMs) || "–"}
          note={stats.fastestMs != null ? `fastest ${fmtSeconds(stats.fastestMs)} · slowest ${fmtSeconds(stats.slowestMs)}` : "No finished runs yet"}
        />
        <Tile label="Last run" value={stats.lastAt ? fmtDate(stats.lastAt).split(",")[0] : "–"} note={stats.lastAt ? fmtDate(stats.lastAt) : undefined} />
      </div>
      {stats.steps.length > 0 && (
        <div className="card p-5">
          <p className="font-semibold">Where the time goes</p>
          <p className="muted mt-0.5 text-xs">Average seconds each step took, across finished runs.</p>
          <ul className="mt-4 space-y-3">
            {stats.steps.map((s) => (
              <li key={s.position} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <span className="truncate">
                  <span className="muted">{s.position}</span> {s.name}
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, s.share)}%` }} />
                </span>
                <span className="mono text-xs tabular-nums">
                  {fmtSeconds(s.avgMs)} · {s.share}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
