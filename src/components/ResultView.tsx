import { asProfile } from "@/lib/types";

/**
 * A chain's result. Treendr's chains end in a dating profile (JSON), which is
 * shown as a profile card; anything else is shown as text.
 */
export default function ResultView({ output, compact = false }: { output: string | null; compact?: boolean }) {
  if (!output) return <p className="muted text-sm italic">No result.</p>;
  const profile = asProfile(output);

  if (!profile) {
    return <div className={`prose-box ${compact ? "max-h-40 overflow-hidden" : ""}`}>{output}</div>;
  }

  const lines = compact ? profile.prompts.slice(0, 2) : profile.prompts;
  return (
    <div className="space-y-3">
      <div>
        <p className="display text-3xl">
          {profile.name}
          {profile.age ? <span className="text-ink-3">, {profile.age}</span> : null}
        </p>
        {profile.species && <p className="muted text-sm">{profile.species}</p>}
        {profile.bio && <p className="mt-1 italic">{profile.bio}</p>}
      </div>
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={i} className="rounded-xl bg-surface-2 px-4 py-3">
            {l.prompt && <p className="eyebrow">{l.prompt}</p>}
            <p className={compact ? "mt-0.5 text-sm" : "display mt-1 text-xl leading-snug"}>{l.answer}</p>
          </li>
        ))}
      </ul>
      {compact && profile.prompts.length > lines.length && <p className="muted text-xs">+{profile.prompts.length - lines.length} more lines</p>}
    </div>
  );
}
