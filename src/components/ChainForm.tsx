"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/(app)/chains/actions";

/** Name and description of a chain; on edit, whether Treendr may use it. */
export default function ChainForm({
  action,
  initial,
  submitLabel,
  cancelHref,
  showActive = false,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  initial?: { name: string; description: string | null; is_active: boolean };
  submitLabel: string;
  cancelHref: string;
  showActive?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form action={formAction} className="card space-y-6 p-6">
      <div>
        <label htmlFor="name" className="label">
          Name
        </label>
        <span className="hint">What the chain is for, in a few words. For example: Deadpan botanist.</span>
        <input id="name" name="name" required maxLength={80} defaultValue={initial?.name ?? ""} autoFocus className="field mt-2" />
      </div>
      <div>
        <label htmlFor="description" className="label">
          Description <span className="muted font-normal">(optional)</span>
        </label>
        <span className="hint">One or two lines on what makes this chain different from the others.</span>
        <textarea id="description" name="description" rows={3} maxLength={500} defaultValue={initial?.description ?? ""} className="field mt-2" />
      </div>
      {showActive && (
        <label className="flex items-start gap-3">
          <input type="checkbox" name="is_active" defaultChecked={initial?.is_active ?? true} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
          <span>
            <span className="label">Active</span>
            <span className="hint">
              Treendr may pick this chain for new trees (if it has a share of the mix). Turn it off to keep a draft you can still run
              here.
            </span>
          </span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <Link href={cancelHref} className="btn btn-quiet">
          Cancel
        </Link>
        {state?.error && (
          <p role="alert" className="text-sm text-warn">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
