"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { FormState } from "@/app/(app)/chains/actions";

export type ModelOption = { id: string; label: string; vision: boolean };

type Initial = {
  name: string;
  system_prompt: string;
  user_prompt: string | null;
  model_id: string | null;
  fallback_model_id: string | null;
  temperature: number;
  max_tokens: number;
};

const creativityWord = (t: number) => (t < 0.45 ? "precise" : t < 0.95 ? "balanced" : t < 1.4 ? "playful" : "wild");

/** One step of a chain: its prompts, model and settings. */
export default function StepForm({
  action,
  initial,
  position,
  total,
  models,
  cancelHref,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  initial?: Initial;
  /** 1-based place of this step in the chain. */
  position: number;
  /** How many steps the chain will have, this one included. */
  total: number;
  models: ModelOption[];
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [temperature, setTemperature] = useState(initial?.temperature ?? 0.7);
  const first = position === 1;
  const last = position === total;
  const ph = (s: string) => `{{${s}}}`;

  return (
    <form action={formAction} className="space-y-6">
      <div className="card space-y-6 p-6">
        <div className="rounded-xl bg-surface-2 px-4 py-3 text-sm leading-relaxed">
          <p>
            <b>Step {position}</b> reads <b>{first ? "the photo" : `what step ${position - 1} writes`}</b> and its reply becomes{" "}
            <b>{last ? "the result" : `step ${position + 1}'s input`}</b>.
          </p>
        </div>

        <div>
          <label htmlFor="name" className="label">
            Name
          </label>
          <span className="hint">What this step produces, in a word or two. For example: Field notes.</span>
          <input id="name" name="name" required maxLength={80} defaultValue={initial?.name ?? ""} autoFocus className="field mt-2" />
        </div>

        <div>
          <label htmlFor="system_prompt" className="label">
            Instructions
          </label>
          <span className="hint">
            Who the AI is and how it should write. This is the system prompt, sent first on every run.
          </span>
          <textarea
            id="system_prompt"
            name="system_prompt"
            required
            rows={12}
            defaultValue={initial?.system_prompt ?? ""}
            className="field mt-2 font-mono text-[0.85rem]"
          />
        </div>

        <div>
          <label htmlFor="user_prompt" className="label">
            Message <span className="muted font-normal">(optional)</span>
          </label>
          <span className="hint">
            {first ? (
              <>Sent together with the photo. For example: Take your field notes on this tree.</>
            ) : (
              <>
                Write <span className="mono">{ph("input")}</span> where step {position - 1}&apos;s text should go. Leave it empty to pass that
                text along as it is.
              </>
            )}
          </span>
          <textarea
            id="user_prompt"
            name="user_prompt"
            rows={4}
            defaultValue={initial?.user_prompt ?? ""}
            className="field mt-2 font-mono text-[0.85rem]"
          />
          <details className="mt-2 text-sm">
            <summary className="muted underline decoration-dotted underline-offset-4">Other placeholders</summary>
            <ul className="muted mt-2 list-disc space-y-1 pl-5">
              <li>
                <span className="mono">{ph("input")}</span> or <span className="mono">{ph("notes")}</span>: the previous step&apos;s reply.
              </li>
              <li>
                <span className="mono">{ph("spot")}</span>: where the tree is, typed in when the chain runs.
              </li>
              <li>
                <span className="mono">{ph("prompts")}</span>: Treendr&apos;s list of dating-profile prompts.
              </li>
            </ul>
          </details>
        </div>
      </div>

      <div className="card space-y-6 p-6">
        <div>
          <label htmlFor="model_id" className="label">
            Model
          </label>
          <span className="hint">
            {first ? "Step 1 needs a model that can see photos." : "Any model will do for a text step."} &ldquo;App default&rdquo; uses whatever
            the server is configured with.
          </span>
          <select id="model_id" name="model_id" defaultValue={initial?.model_id ?? ""} className="field mt-2">
            <option value="">App default</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
                {m.vision ? " · sees photos" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="temperature" className="label">
            Creativity <span className="muted font-normal">· {temperature.toFixed(1)}, {creativityWord(temperature)}</span>
          </label>
          <span className="hint">Low sticks to the facts; high takes more chances. Describing wants low, joking wants high.</span>
          <input
            id="temperature"
            name="temperature"
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            className="mt-3 w-full accent-[var(--accent)]"
          />
          <div className="muted flex justify-between text-xs">
            <span>0 · precise</span>
            <span>1 · balanced</span>
            <span>2 · wild</span>
          </div>
        </div>

        <details>
          <summary className="label cursor-pointer">
            Advanced <span className="muted text-sm font-normal">· max length, fallback model</span>
          </summary>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="max_tokens" className="label">
                Max length
              </label>
              <span className="hint">In tokens (roughly ¾ of a word each). 2000 is plenty for a paragraph.</span>
              <input
                id="max_tokens"
                name="max_tokens"
                type="number"
                min={1}
                max={32000}
                step={1}
                defaultValue={initial?.max_tokens ?? 2000}
                className="field mt-2"
              />
            </div>
            <div>
              <label htmlFor="fallback_model_id" className="label">
                Fallback model
              </label>
              <span className="hint">Tried once if the main model is overloaded. Same provider only.</span>
              <select id="fallback_model_id" name="fallback_model_id" defaultValue={initial?.fallback_model_id ?? ""} className="field mt-2">
                <option value="">None</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </details>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : initial ? "Save step" : "Add step"}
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
