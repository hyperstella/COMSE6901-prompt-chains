import { notFound } from "next/navigation";
import ChainForm from "@/components/ChainForm";
import DeleteButton from "@/components/DeleteButton";
import { Back, PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { getChain } from "@/lib/chains";
import { deleteChain, updateChain } from "../../actions";

export const metadata = { title: "Edit chain" };

export default async function EditChainPage({ params }: PageProps<"/chains/[id]/edit">) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const loaded = await getChain(db, id);
  if (!loaded) notFound();
  const { chain, steps } = loaded;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Back href={`/chains/${chain.id}`} label={chain.name} />
      <PageHead title="Edit chain" />
      <ChainForm action={updateChain.bind(null, chain.id)} initial={chain} submitLabel="Save" cancelHref={`/chains/${chain.id}`} showActive />
      <div className="card flex flex-wrap items-center justify-between gap-3 border-warn/30 p-5">
        <div>
          <p className="font-semibold">Delete this chain</p>
          <p className="muted text-sm">Its {steps.length} step{steps.length === 1 ? "" : "s"} and all of its saved results go with it.</p>
        </div>
        <DeleteButton action={deleteChain.bind(null, chain.id)} confirm={`Delete "${chain.name}" and everything it produced?`} label="Delete chain" className="btn btn-danger" />
      </div>
    </div>
  );
}
