import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DeleteButton from "@/components/DeleteButton";
import ResultView from "@/components/ResultView";
import { Back } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { fmtDate, fmtSeconds, getRun } from "@/lib/chains";
import { deleteRun } from "../../chains/actions";

export const metadata = { title: "Result" };

/** One run: the photo, the result, and every step's reply along the way. */
export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const run = await getRun(db, id);
  if (!run) notFound();

  async function remove() {
    "use server";
    const result = await deleteRun(id, run!.chain_id);
    if (result.error) return result;
    redirect(run!.chain_id ? `/chains/${run!.chain_id}/results` : "/");
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Back href={run.chain_id ? `/chains/${run.chain_id}` : "/"} label={run.chain_name} />
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/compare/runs?a=${run.id}`} className="btn btn-quiet btn-sm">
            Compare with another result
          </Link>
          <DeleteButton action={remove} confirm="Delete this result?" label="Delete result" />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <img src={run.image_url} alt="" className="card w-full object-cover" />
          <dl className="muted mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt>Chain</dt>
            <dd className="text-ink">{run.chain_id ? <Link href={`/chains/${run.chain_id}`} className="underline decoration-dotted underline-offset-4">{run.chain_name}</Link> : run.chain_name}</dd>
            <dt>When</dt>
            <dd className="text-ink">{fmtDate(run.started_at)}</dd>
            {run.spot && (
              <>
                <dt>Where</dt>
                <dd className="text-ink">{run.spot}</dd>
              </>
            )}
            {run.duration_ms != null && (
              <>
                <dt>Took</dt>
                <dd className="text-ink">{fmtSeconds(run.duration_ms)}</dd>
              </>
            )}
            {run.user_email && (
              <>
                <dt>Run by</dt>
                <dd className="text-ink">{run.user_email}</dd>
              </>
            )}
          </dl>
        </div>

        <div className="space-y-6">
          <section className="card border-like/40 p-5">
            <p className="eyebrow text-like">The result</p>
            {run.status === "failed" ? (
              <>
                <p className="mt-2 font-semibold">This run didn&apos;t finish.</p>
                <p className="mt-1 text-sm text-warn">{run.error}</p>
              </>
            ) : run.status === "running" ? (
              <p className="muted mt-2 text-sm">Still running, or the page was closed before it finished.</p>
            ) : (
              <div className="mt-3">
                <ResultView output={run.output} />
              </div>
            )}
          </section>

          <section>
            <h2 className="display text-3xl">How it got there</h2>
            <p className="muted mt-1 text-sm">Each step&apos;s reply, in order. Step 1 saw the photo; every later step read the reply above it.</p>
            {run.steps.length === 0 ? (
              <p className="muted mt-3 text-sm">No step finished.</p>
            ) : (
              <ol className="steps mt-4">
                {run.steps.map((s) => (
                  <li key={s.position}>
                    <article className="card p-5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="step-no !h-8 !w-8 !text-base">{s.position}</span>
                        <h3 className="font-semibold">{s.name}</h3>
                        <span className="muted mono ml-auto text-xs">
                          {s.model} · {fmtSeconds(s.latency_ms)}
                          {run.duration_ms ? ` · ${Math.round((s.latency_ms / run.duration_ms) * 100)}% of the run` : ""} ·{" "}
                          {s.output.trim().split(/\s+/).filter(Boolean).length} words
                        </span>
                      </div>
                      <div className="prose-box mt-3">{s.output}</div>
                    </article>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
