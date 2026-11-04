import Link from "next/link";

export function PageHead({ eyebrow, title, lead, children }: { eyebrow?: string; title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="display mt-1 text-5xl sm:text-6xl">{title}</h1>
        {lead && <div className="muted mt-3 max-w-2xl leading-relaxed">{lead}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Back({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="muted inline-flex items-center gap-1 text-sm hover:text-ink">
      <span aria-hidden>←</span> {label}
    </Link>
  );
}

/** Shown when prompt_chain_runs (supabase/chains_tool.sql) hasn't been created yet. */
export function SetupNotice() {
  return (
    <div className="card border-warn/40 p-5">
      <p className="font-semibold">One more table to create</p>
      <p className="muted mt-1 text-sm leading-relaxed">
        Results are saved in <span className="mono">prompt_chain_runs</span>, which doesn&apos;t exist in the database yet. Run{" "}
        <span className="mono">supabase/chains_tool.sql</span> from this app&apos;s repo in the Supabase SQL editor, then reload.
        Everything else here works without it.
      </p>
    </div>
  );
}

export function ErrorNotice({ text }: { text: string }) {
  return (
    <p role="alert" className="text-sm text-warn">
      {text}
    </p>
  );
}

/** "Photo → Step 1 → Step 2 → Result", as pills. */
export function Pipeline({ steps, size = "sm" }: { steps: { name: string }[]; size?: "sm" | "md" }) {
  const pill = size === "md" ? "pill text-sm py-1 px-3" : "pill";
  const arrow = <span className="text-ink-3" aria-hidden>→</span>;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className={pill}>Photo</span>
      {arrow}
      {steps.length === 0 ? (
        <>
          <span className={`${pill} italic`}>no steps yet</span>
          {arrow}
        </>
      ) : (
        steps.map((s, i) => (
          <span key={i} className="contents">
            <span className={`${pill} pill-accent`}>
              <span className="opacity-60">{i + 1}</span> {s.name}
            </span>
            {arrow}
          </span>
        ))
      )}
      <span className={`${pill} pill-like`}>Result</span>
    </div>
  );
}
