import Link from "next/link";
import ResultView from "@/components/ResultView";
import { Back, PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { fmtDate, fmtSeconds, getRun, type Run } from "@/lib/chains";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare results" };

const words = (s: string | null | undefined) => (s ? s.trim().split(/\s+/).filter(Boolean).length : 0);

/** Two saved runs next to each other: results first, then step by step. */
export default async function CompareRunsPage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { db } = await requireSuperadmin();
  const { a, b } = await searchParams;
  const [runA, runB, { data: recent }] = await Promise.all([
    a ? getRun(db, a) : null,
    b ? getRun(db, b) : null,
    db.from("prompt_chain_runs").select("id, chain_name, status, started_at, duration_ms").order("started_at", { ascending: false }).limit(60).returns<Pick<Run, "id" | "chain_name" | "status" | "started_at" | "duration_ms">[]>(),
  ]);
  const options = recent ?? [];

  const picker = (
    <form action="/compare/runs" className="card grid items-end gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      {(["a", "b"] as const).map((key) => (
        <label key={key} className="block min-w-0">
          <span className="label">Result {key.toUpperCase()}</span>
          <select name={key} defaultValue={(key === "a" ? runA?.id : runB?.id) ?? options[key === "a" ? 0 : 1]?.id ?? ""} className="field mt-2">
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {r.chain_name} · {fmtDate(r.started_at)} · {r.status === "succeeded" ? fmtSeconds(r.duration_ms) : r.status}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className="btn btn-primary">Compare</button>
    </form>
  );

  const head = (
    <PageHead eyebrow="Compare" title="Two results" lead={<p>Pick any two saved results. Their profiles sit side by side, then every step, with times and lengths.</p>}>
      <Link href="/compare" className="btn btn-like">
        Run two chains
      </Link>
    </PageHead>
  );

  if (!runA || !runB) {
    return (
      <div className="space-y-6">
        <Back href="/" label="All chains" />
        {head}
        {options.length < 2 ? <p className="muted">There need to be at least two saved results. Run a chain or two first.</p> : picker}
      </div>
    );
  }

  const runs = [runA, runB] as const;
  const samePhoto = runA.image_url === runB.image_url;
  const stepCount = Math.max(runA.steps.length, runB.steps.length);
  const better = (x: number | null, y: number | null) => (x != null && y != null && x !== y ? (x < y ? 0 : 1) : -1);
  const fasterIdx = better(runA.duration_ms, runB.duration_ms);
  const rows: [string, (r: Run) => string, number][] = [
    ["Chain", (r) => r.chain_name, -1],
    ["When", (r) => fmtDate(r.started_at), -1],
    ["Took", (r) => (r.status === "succeeded" ? fmtSeconds(r.duration_ms) : r.status), fasterIdx],
    ["Steps", (r) => String(r.steps.length), -1],
    ["Result length", (r) => `${words(r.output)} words`, -1],
    ["Where", (r) => r.spot ?? "–", -1],
  ];

  return (
    <div className="space-y-8">
      <Back href="/" label="All chains" />
      {head}
      {picker}

      {!samePhoto && <p className="card border-warn/40 p-4 text-sm">These two results are from different photos, so differences come from the trees as well as the chains.</p>}

      <section className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th className="p-3 font-normal text-ink-3" />
              <th className="p-3">
                <span className="pill pill-accent">A</span>
              </th>
              <th className="p-3">
                <span className="pill pill-like">B</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, get, win]) => (
              <tr key={label} className="border-b border-line last:border-0">
                <td className="muted p-3">{label}</td>
                {runs.map((r, i) => (
                  <td key={i} className={`p-3 ${win === i ? "font-semibold text-ok" : ""}`}>
                    {get(r)}
                    {win === i ? " · faster" : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="display text-3xl">The results</h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {runs.map((r, i) => (
            <article key={i} className="card overflow-hidden border-like/40">
              <img src={r.image_url} alt="" className="aspect-[16/9] w-full object-cover" />
              <div className="p-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className={`pill ${i === 0 ? "pill-accent" : "pill-like"}`}>{i === 0 ? "A" : "B"}</span>
                  <Link href={`/runs/${r.id}`} className="font-semibold hover:underline">
                    {r.chain_name}
                  </Link>
                </div>
                {r.status === "failed" ? <p className="text-sm text-warn">{r.error}</p> : <ResultView output={r.output} />}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="display text-3xl">Step by step</h2>
        <p className="muted mt-1 text-sm">Each row is the same place in the two chains.</p>
        <div className="mt-4 space-y-4">
          {Array.from({ length: stepCount }, (_, n) => (
            <div key={n} className="grid gap-4 lg:grid-cols-2">
              {runs.map((r, i) => {
                const s = r.steps[n];
                const other = runs[1 - i].steps[n];
                const quicker = s && other && s.latency_ms < other.latency_ms;
                return s ? (
                  <article key={i} className="card min-w-0 p-4">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="step-no !h-7 !w-7 !text-sm">{s.position}</span>
                      <h3 className="font-semibold">{s.name}</h3>
                      <span className={`mono ml-auto text-xs ${quicker ? "text-ok" : "text-ink-3"}`}>
                        {fmtSeconds(s.latency_ms)} · {words(s.output)} words
                      </span>
                    </div>
                    <p className="muted mono mt-1 text-xs">{s.model}</p>
                    <div className="prose-box mt-3 max-h-80 overflow-auto">{s.output}</div>
                  </article>
                ) : (
                  <div key={i} className="card muted flex items-center justify-center p-4 text-sm italic opacity-60">
                    No step {n + 1} in this chain
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
