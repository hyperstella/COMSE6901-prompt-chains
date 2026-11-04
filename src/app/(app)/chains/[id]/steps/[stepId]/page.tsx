import { notFound, redirect } from "next/navigation";
import DeleteButton from "@/components/DeleteButton";
import StepForm from "@/components/StepForm";
import { Back, PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { getChain, getStep, listModels, modelLabel } from "@/lib/chains";
import { deleteStep, updateStep } from "../../../actions";

export const metadata = { title: "Edit step" };

export default async function EditStepPage({ params }: PageProps<"/chains/[id]/steps/[stepId]">) {
  const { db } = await requireSuperadmin();
  const { id, stepId } = await params;
  const [loaded, step, models] = await Promise.all([getChain(db, id), getStep(db, stepId), listModels(db)]);
  if (!loaded || !step || step.chain_id !== id) notFound();
  const { chain, steps } = loaded;

  async function remove() {
    "use server";
    const result = await deleteStep(stepId, id);
    if (result.error) return result;
    redirect(`/chains/${id}`);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Back href={`/chains/${chain.id}`} label={chain.name} />
      <PageHead title={`Step ${step.position}: ${step.name}`} />
      <StepForm
        action={updateStep.bind(null, step.id, chain.id)}
        initial={step}
        position={step.position}
        total={steps.length}
        models={models.map((m) => ({ id: m.id, label: modelLabel(m), vision: m.supports_vision }))}
        cancelHref={`/chains/${chain.id}`}
      />
      <div className="card flex flex-wrap items-center justify-between gap-3 border-warn/30 p-5">
        <div>
          <p className="font-semibold">Delete this step</p>
          <p className="muted text-sm">The steps after it move up one place.</p>
        </div>
        <DeleteButton action={remove} confirm={`Delete step ${step.position}, "${step.name}"?`} label="Delete step" className="btn btn-danger" />
      </div>
    </div>
  );
}
