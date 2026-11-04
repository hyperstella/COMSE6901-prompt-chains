"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { moveStep } from "@/app/(app)/chains/actions";

/** Edit, move up and move down for one step on the chain page. Delete is in the editor. */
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
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ error?: string }>) => {
    setError(null);
    start(async () => {
      const result = await fn();
      if (result.error) setError(result.error);
      // On success the action revalidates the page, and its response re-renders it.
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
      </div>
      {error && (
        <span role="alert" className="text-xs text-warn">
          {error}
        </span>
      )}
    </div>
  );
}
