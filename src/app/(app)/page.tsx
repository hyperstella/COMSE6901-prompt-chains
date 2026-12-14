import Link from "next/link";
import { ErrorNotice, PageHead, Pipeline, SetupNotice } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { fmtSeconds, listChains, shareOf } from "@/lib/chains";

export const dynamic = "force-dynamic";

export default async function ChainsPage() {
  const { db } = await requireSuperadmin();
  const { chains, error, setupNeeded } = await listChains(db);

  return (
    <div className="space-y-10">
      <PageHead
        eyebrow="Treendr"
        title="Prompt chains"
        lead={
          <p>
            A prompt chain is the recipe the AI follows to turn a photo of a tree into its dating profile. It&apos;s a short list of
            steps, and each step is one prompt.
          </p>
        }
      >
        <Link href="/compare" className="btn btn-quiet">
          Compare two chains
        </Link>
        <Link href="/chains/new" className="btn btn-primary">
          New chain
        </Link>
      </PageHead>

      {/* How a chain works, in one picture. */}
      <section className="card p-5 sm:p-6">
        <Pipeline steps={[{ name: "Look at the photo, write notes" }, { name: "Turn the notes into a profile" }]} size="md" />
        <ol className="mt-5 grid gap-4 text-sm leading-relaxed sm:grid-cols-3">
          <li className="flex gap-3">
            <span className="step-no !h-7 !w-7 !text-sm">1</span>
            <span>
              <b>Step 1 looks at the photo</b> and writes about it.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="step-no !h-7 !w-7 !text-sm">2</span>
            <span>
              <b>Each next step reads</b> what the step before it wrote, and writes something new from that.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="step-no !h-7 !w-7 !text-sm">3</span>
            <span>
              <b>The last step&apos;s reply is the result.</b> For Treendr, that&apos;s the tree&apos;s dating profile.
            </span>
          </li>
        </ol>
      </section>

      {setupNeeded && <SetupNotice />}
      {error && <ErrorNotice text={error} />}

      <section>
        <h2 className="display text-3xl">Your chains</h2>
        {chains.length === 0 ? (
          <div className="card mt-4 p-8 text-center">
            <p className="display text-3xl">No chains yet</p>
            <p className="muted mt-2">Create one, give it a step or two, then run it on a tree photo.</p>
            <Link href="/chains/new" className="btn btn-primary mt-5">
              Create the first chain
            </Link>
          </div>
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {chains.map((c) => {
              const share = shareOf(c, chains);
              return (
                <li key={c.id} className="card flex flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="display text-3xl">
                      <Link href={`/chains/${c.id}`} className="hover:underline">
                        {c.name}
                      </Link>
                    </h3>
                    {!c.is_active ? (
                      <span className="pill shrink-0">Off</span>
                    ) : share > 0 ? (
                      <span className="pill pill-ok shrink-0" title="Share of new Treendr trees that run through this chain">
                        {share}% of new trees
                      </span>
                    ) : (
                      <span className="pill shrink-0" title="Active, but with no share of the mix">
                        Not used yet
                      </span>
                    )}
                  </div>
                  {c.description && <p className="muted mt-1.5 text-sm leading-relaxed">{c.description}</p>}
                  <div className="mt-4">
                    <Pipeline steps={c.steps} />
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                    {[
                      ["Runs", String(c.runs)],
                      ["Finished", c.successRate == null ? "–" : `${c.successRate}%`],
                      ["Avg time", fmtSeconds(c.avgMs) || "–"],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-surface-2 px-2 py-2">
                        <dt className="muted text-[11px] uppercase tracking-wide">{k}</dt>
                        <dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                    <Link href={`/chains/${c.id}`} className="btn btn-quiet btn-sm">
                      Open
                    </Link>
                    <Link href={`/chains/${c.id}#try`} className="btn btn-like btn-sm">
                      Run
                    </Link>
                    <Link href={`/chains/${c.id}/results`} className="muted ml-auto text-sm hover:text-ink">
                      {c.runs} result{c.runs === 1 ? "" : "s"}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
