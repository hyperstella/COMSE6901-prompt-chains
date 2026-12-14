import Link from "next/link";
import CompareChains from "@/components/CompareChains";
import { PageHead } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { listChains, listTreePhotos } from "@/lib/chains";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare chains" };

/** Two chains, one photo, side by side. */
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { db } = await requireSuperadmin();
  const [{ a, b }, { chains }, photos] = await Promise.all([searchParams, listChains(db), listTreePhotos(db, 12)]);

  return (
    <div>
      <PageHead
        eyebrow="Compare"
        title="Side by side"
        lead={<p>Run two chains on the same tree photo at the same time, and read what each one wrote next to the other. Both runs are saved as results.</p>}
      >
        <Link href="/compare/runs" className="btn btn-quiet">
          Compare saved results
        </Link>
      </PageHead>
      <CompareChains chains={chains.map((c) => ({ id: c.id, name: c.name, steps: c.steps }))} photos={photos} initialA={a} initialB={b} />
    </div>
  );
}
