"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteStep, moveStep } from "@/app/(app)/chains/actions";

/** Edit, move up, move down and delete for one step on the chain page. */
export default function StepActions({
  stepId,
  chainId,
  index,
  total,
  name,
}: {
  stepId: string;
  chainId: string;
  index: number;
  total: number;
  name: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ error?: string }>) => {
    setError(null);
    start(async () => {
      const result = await fn();
      if (result.error) setError(result.error);
      else router.refresh(); // show the new order
    });
  };

  const iconBtn = "btn btn-quiet btn-sm !px-2.5";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <Link href={`/chains/${chainId}/steps/${stepId}`} className="btn btn-quiet btn-sm">
          Edit
        </Link>
        <button
          type="button"
          className={iconBtn}
          title="Move up"
          aria-label={`Move ${name} up`}
          disabled={pending || index === 0}
          onClick={() => run(() => moveStep(stepId, chainId, "up"))}
        >
          ↑
        </button>
        <button
          type="button"
          className={iconBtn}
          title="Move down"
          aria-label={`Move ${name} down`}
          disabled={pending || index === total - 1}
          onClick={() => run(() => moveStep(stepId, chainId, "down"))}
        >
          ↓
        </button>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          disabled={pending}
          onClick={() => {
            if (!confirm(`Delete step ${index + 1}, "${name}"? The steps after it move up.`)) return;
            run(() => deleteStep(stepId, chainId));
          }}
        >
          Delete
        </button>
      </div>
      {error && (
        <span role="alert" className="text-xs text-warn">
          {error}
        </span>
      )}
    </div>
  );
}
