import ChainForm from "@/components/ChainForm";
import { Back, PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { createChain } from "../actions";

export const metadata = { title: "New chain" };

export default async function NewChainPage() {
  await requireSuperadmin();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Back href="/" label="All chains" />
      <PageHead title="New chain" lead="Name it first. You'll add its steps on the next page." />
      <ChainForm action={createChain} submitLabel="Create chain" cancelHref="/" />
    </div>
  );
}
