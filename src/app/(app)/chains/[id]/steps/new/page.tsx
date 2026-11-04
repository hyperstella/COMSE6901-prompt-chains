import { notFound } from "next/navigation";
import StepForm from "@/components/StepForm";
import { Back, PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { getChain, listModels, modelLabel } from "@/lib/chains";
import { createStep } from "../../../actions";

export const metadata = { title: "New step" };

export default async function NewStepPage({ params }: PageProps<"/chains/[id]/steps/new">) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const [loaded, models] = await Promise.all([getChain(db, id), listModels(db)]);
  if (!loaded) notFound();
  const { chain, steps } = loaded;
  const position = steps.length + 1;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Back href={`/chains/${chain.id}`} label={chain.name} />
      <PageHead
        title={`Step ${position}`}
        lead={position === 1 ? "The first step. It gets the photo and writes about it." : `It will come after “${steps[steps.length - 1].name}” and read what that step writes.`}
      />
      <StepForm
        action={createStep.bind(null, chain.id)}
        position={position}
        total={position}
        models={models.map((m) => ({ id: m.id, label: modelLabel(m), vision: m.supports_vision }))}
        cancelHref={`/chains/${chain.id}`}
      />
    </div>
  );
}
