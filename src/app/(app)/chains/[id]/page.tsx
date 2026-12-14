import Link from "next/link";
import { notFound } from "next/navigation";
import ChainStatsView from "@/components/ChainStatsView";
import DeleteButton from "@/components/DeleteButton";
import ResultView from "@/components/ResultView";
import RunChain from "@/components/RunChain";
import StepActions from "@/components/StepActions";
import { Back, Pipeline, SetupNotice } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { fmtDate, getChain, listChains, listRuns, listTreePhotos, modelLabel, shareOf, type Step } from "@/lib/chains";
import { chainStats } from "@/lib/stats";
import { ADMIN_URL } from "@/lib/links";
import { deleteChain, duplicateChain } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/chains/[id]">) {
  const { db } = await requireSuperadmin();
  const { data } = await db.from("prompt_chains").select("name").eq("id", (await params).id).maybeSingle();
  return { title: data?.name ?? "Chain" };
}

export default async function ChainPage({ params }: PageProps<"/chains/[id]">) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const [loaded, { chains }, { runs: allRuns, missing }, photos] = await Promise.all([
    getChain(db, id),
    listChains(db),
    listRuns(db, id, 200),
    listTreePhotos(db, 12),
  ]);
  if (!loaded) notFound();
  const { chain, steps, weight } = loaded;
  const runs = allRuns.slice(0, 6);
  const stats = chainStats(allRuns);
  const share = shareOf({ id: chain.id, weight, is_active: chain.is_active }, chains);
  const total = chains.find((c) => c.id === chain.id)?.runs ?? runs.length;

  return (
    <div className="space-y-12">
      <div>
        <Back href="/" label="All chains" />
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="display text-5xl sm:text-6xl">{chain.name}</h1>
            {chain.description && <p className="muted mt-3 max-w-2xl leading-relaxed">{chain.description}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              {chain.is_active ? <span className="pill pill-ok">Active</span> : <span className="pill">Off: Treendr never picks it</span>}
              <span className="pill">
                {steps.length} step{steps.length === 1 ? "" : "s"}
              </span>
              <span className="pill" title="Set in the admin panel's Prompt chains page">
                {share > 0 ? `Writes ${share}% of new Treendr trees` : "Not used by Treendr yet"}
              </span>
              <a href={`${ADMIN_URL}/chains`} className="muted text-xs underline decoration-dotted underline-offset-4 hover:text-ink">
                change the share
              </a>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href={`/compare?a=${chain.id}`} className="btn btn-quiet">
              Compare
            </Link>
            <form action={duplicateChain.bind(null, chain.id)}>
              <button className="btn btn-quiet">Duplicate</button>
            </form>
            <Link href={`/chains/${chain.id}/edit`} className="btn btn-quiet">
              Edit
            </Link>
            <DeleteButton
              action={deleteChain.bind(null, chain.id)}
              confirm={`Delete "${chain.name}"? Its ${steps.length} step${steps.length === 1 ? "" : "s"} and ${total} saved result${total === 1 ? "" : "s"} go with it.`}
              label="Delete chain"
              className="btn btn-danger"
            />
          </div>
        </div>
      </div>

      {/* ----------------------------------------------------------- numbers */}
      {!missing && (
        <section>
          <h2 className="display text-3xl">How it&apos;s doing</h2>
          <p className="muted mt-1 mb-4 text-sm">From this chain&apos;s saved runs{allRuns.length === 200 ? " (the latest 200)" : ""}.</p>
          <ChainStatsView stats={stats} />
        </section>
      )}

      {/* ----------------------------------------------------------- steps */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="display text-3xl">Steps</h2>
            <p className="muted mt-1 text-sm">
              Step 1 looks at the photo. Each step after that reads what the step before it wrote. The last step&apos;s reply is the
              result.
            </p>
          </div>
          <Link href={`/chains/${chain.id}/steps/new`} className="btn btn-primary">
            Add a step
          </Link>
        </div>
        <div className="mt-4">
          <Pipeline steps={steps} />
        </div>

        {steps.length === 0 ? (
          <div className="card mt-6 p-8 text-center">
            <p className="display text-3xl">No steps yet</p>
            <p className="muted mt-2">The first step will look at the photo. A good start: ask for a paragraph of field notes.</p>
            <Link href={`/chains/${chain.id}/steps/new`} className="btn btn-primary mt-5">
              Add the first step
            </Link>
          </div>
        ) : (
          <ol className="steps mt-6">
            {steps.map((s, i) => (
              <li key={s.id}>
                <StepCard step={s} index={i} total={steps.length} chainId={chain.id} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* ------------------------------------------------------------- try */}
      <section id="try">
        <h2 className="display text-3xl">Try it</h2>
        <p className="muted mt-1 text-sm">Pick a photo, press Run, and watch each step write. The run is saved under Results.</p>
        <div className="mt-4">
          <RunChain chainId={chain.id} steps={steps.map((s) => ({ position: s.position, name: s.name }))} photos={photos} />
        </div>
      </section>

      {/* --------------------------------------------------------- results */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="display text-3xl">Results</h2>
            <p className="muted mt-1 text-sm">What this chain has produced, newest first.</p>
          </div>
          {total > runs.length && (
            <Link href={`/chains/${chain.id}/results`} className="btn btn-quiet btn-sm">
              See all {total}
            </Link>
          )}
        </div>
        {missing ? (
          <div className="mt-4">
            <SetupNotice />
          </div>
        ) : runs.length === 0 ? (
          <p className="muted mt-4 text-sm">Nothing yet. Run the chain above and the result lands here.</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {runs.map((r) => (
              <li key={r.id}>
                <Link href={`/runs/${r.id}`} className="card block overflow-hidden transition-transform hover:-translate-y-0.5">
                  <img src={r.image_url} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="muted">{fmtDate(r.started_at)}</span>
                      {r.status === "failed" ? <span className="pill pill-warn">Failed</span> : r.status === "running" ? <span className="pill">Running</span> : null}
                    </div>
                    <div className="mt-3">
                      {r.status === "failed" ? <p className="text-sm text-warn">{r.error}</p> : <ResultView output={r.output} compact />}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const PREVIEW = 260;

function StepCard({ step, index, total, chainId }: { step: Step; index: number; total: number; chainId: string }) {
  const reads = index === 0 ? "the photo" : `what step ${index} writes`;
  const writes = index === total - 1 ? "the result" : `the input for step ${index + 2}`;
  const long = step.system_prompt.length > PREVIEW;

  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="step-no">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-semibold">{step.name}</h3>
          <p className="mt-1 text-sm text-ink-2">
            Reads <b className="text-ink">{reads}</b> and writes <b className="text-ink">{writes}</b>.
          </p>
          <p className="muted mt-1 text-xs">
            {modelLabel(step.model)} · creativity {step.temperature} · up to {step.max_tokens} tokens
          </p>
        </div>
        <StepActions stepId={step.id} chainId={chainId} index={index} total={total} name={step.name} />
      </div>
      <details className="mt-4 group">
        <summary className="text-sm">
          <span className="font-semibold">Instructions</span>{" "}
          <span className="muted group-open:hidden">
            {step.system_prompt.slice(0, PREVIEW).trim()}
            {long ? "…" : ""}
          </span>
          <span className="muted hidden group-open:inline">(system prompt)</span>
        </summary>
        <div className="prose-box mt-2">{step.system_prompt}</div>
        {step.user_prompt && (
          <>
            <p className="mt-3 text-sm font-semibold">
              Message <span className="muted font-normal">(sent {index === 0 ? "with the photo" : `with step ${index}'s text`})</span>
            </p>
            <div className="prose-box mt-1">{step.user_prompt}</div>
          </>
        )}
      </details>
    </article>
  );
}
