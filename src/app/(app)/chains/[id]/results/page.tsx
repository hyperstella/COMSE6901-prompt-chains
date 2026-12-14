import Link from "next/link";
import { notFound } from "next/navigation";
import ChainStatsView from "@/components/ChainStatsView";
import DeleteButton from "@/components/DeleteButton";
import ResultView from "@/components/ResultView";
import { Back, PageHead, SetupNotice } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { fmtDate, fmtSeconds, getChain, listRuns } from "@/lib/chains";
import { chainStats } from "@/lib/stats";
import { deleteRun } from "../../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/chains/[id]/results">) {
  const { db } = await requireSuperadmin();
  const { data } = await db.from("prompt_chains").select("name").eq("id", (await params).id).maybeSingle();
  return { title: `Results · ${data?.name ?? "Chain"}` };
}

/** Everything one chain has produced. */
export default async function ResultsPage({ params }: PageProps<"/chains/[id]/results">) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const [loaded, { runs, missing, error }] = await Promise.all([getChain(db, id), listRuns(db, id, 200)]);
  if (!loaded) notFound();
  const { chain } = loaded;
  const ok = runs.filter((r) => r.status === "succeeded").length;

  return (
    <div className="space-y-6">
      <Back href={`/chains/${chain.id}`} label={chain.name} />
      <PageHead
        eyebrow="Results"
        title={chain.name}
        lead={`${runs.length} run${runs.length === 1 ? "" : "s"}, ${ok} finished. Newest first.`}
      >
        <Link href={`/chains/${chain.id}#try`} className="btn btn-like">
          Run it again
        </Link>
      </PageHead>

      {missing && <SetupNotice />}
      {error && <p className="text-sm text-warn">{error}</p>}

      {!missing && runs.length > 0 && <ChainStatsView stats={chainStats(runs)} />}

      {!missing && runs.length === 0 && <p className="muted">Nothing yet. Run the chain and the result lands here.</p>}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {runs.map((r) => (
          <li key={r.id} className="card flex flex-col overflow-hidden">
            <Link href={`/runs/${r.id}`} className="block">
              <img src={r.image_url} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
            </Link>
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="muted">
                  {fmtDate(r.started_at)}
                  {r.duration_ms ? ` · ${fmtSeconds(r.duration_ms)}` : ""}
                </span>
                {r.status === "failed" ? <span className="pill pill-warn">Failed</span> : r.status === "running" ? <span className="pill">Running</span> : <span className="pill pill-ok">Done</span>}
              </div>
              <div className="mt-3 flex-1">
                {r.status === "failed" ? <p className="text-sm text-warn">{r.error}</p> : <ResultView output={r.output} compact />}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <Link href={`/runs/${r.id}`} className="text-sm underline decoration-dotted underline-offset-4">
                  Open
                </Link>
                <DeleteButton action={deleteRun.bind(null, r.id, chain.id)} confirm="Delete this result?" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
