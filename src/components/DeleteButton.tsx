"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Asks first, then runs a server action that deletes something. */
export default function DeleteButton({
  action,
  confirm: message,
  label = "Delete",
  className = "btn btn-danger btn-sm",
}: {
  action: () => Promise<{ error?: string } | void>;
  confirm: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (!confirm(message)) return;
          setError(null);
          start(async () => {
            const result = await action();
            if (result?.error) setError(result.error);
            else router.refresh(); // actions that redirect never get here
          });
        }}
      >
        {pending ? "Deleting…" : label}
      </button>
      {error && (
        <span role="alert" className="text-xs text-warn">
          {error}
        </span>
      )}
    </span>
  );
}
