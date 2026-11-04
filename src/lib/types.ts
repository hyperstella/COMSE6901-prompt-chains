/** Newline-delimited JSON events streamed by POST /api/run while a chain runs. */
export type RunEvent =
  | { type: "run"; id: string }
  | { type: "step"; position: number; name: string; model: string }
  | { type: "delta"; position: number; text: string }
  | { type: "step_done"; position: number; output: string; latencyMs: number; model: string }
  | { type: "done"; id: string; output: string }
  | { type: "error"; message: string };

/** One step's record inside a saved run (prompt_chain_runs.steps). */
export type RunStep = {
  position: number;
  name: string;
  model: string;
  output: string;
  latency_ms: number;
  status: "ok" | "error";
};

/** The shape Treendr's own chains end with: a tree's dating profile. */
export type TreeProfile = {
  name: string;
  age: number;
  species: string;
  bio: string;
  prompts: { prompt: string; answer: string }[];
};

/** Parses a step's reply as a Treendr profile, if that's what it is. */
export function asProfile(output: string | null | undefined): TreeProfile | null {
  if (!output) return null;
  try {
    const json = output.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
    const p = JSON.parse(json);
    if (p && typeof p === "object" && typeof p.name === "string" && Array.isArray(p.prompts)) {
      return {
        name: String(p.name),
        age: Number(p.age) || 0,
        species: String(p.species ?? ""),
        bio: String(p.bio ?? ""),
        prompts: p.prompts
          .filter((x: unknown) => x && typeof x === "object")
          .map((x: { prompt?: unknown; answer?: unknown }) => ({ prompt: String(x.prompt ?? ""), answer: String(x.answer ?? "") })),
      };
    }
  } catch {
    // plain text
  }
  return null;
}
