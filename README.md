# Treendr Chains

The prompt chain tool for [Treendr](https://github.com/hyperstella/COMSE6901), the dating app for
Columbia's trees. Live at [treendr-chains.vercel.app](https://treendr-chains.vercel.app). Third app on the same Supabase database, next to Treendr itself and the
[admin panel](https://github.com/hyperstella/COMSE6901-admin-panel).

A **prompt chain** is the recipe the AI follows to turn a photo of a tree into its dating profile:
a short list of steps, each one a prompt. Step 1 looks at the photo. Each step after that reads
what the step before it wrote. The last step's reply is the result. That one idea is the whole
interface.

| Page | What it does |
| --- | --- |
| `/` | Every chain, with its steps drawn as `Photo → step → step → Result`, how much of Treendr's traffic it gets, and how many results it has. **Create** a chain. |
| `/chains/[id]` | One chain: **edit** or **delete** it; its steps with **add**, **edit**, **move up / down** and **delete**; **Try it** (run the chain on a tree photo and watch each step write); its latest **results**. |
| `/chains/[id]/steps/new`, `/chains/[id]/steps/[stepId]` | A step: name, instructions (system prompt), message (user prompt, with `{{input}}` for the previous step's reply), model, creativity (temperature), max length, fallback model. |
| `/chains/[id]/results` | Everything the chain produced, with delete. |
| `/runs/[id]` | One result: the photo, the final reply, and every step's reply on the way there. |

Light, dark and system theme from the switch in the header (saved in the browser).

## Who can get in

Every page is behind Google sign-in **and** `profiles.is_superadmin = true`, the same way the
admin panel is: `src/proxy.ts` turns everyone else away on every request, and every page, server
action and the run endpoint check again with `requireSuperadmin()` / `getSuperadmin()`
(`src/lib/auth.ts`) before getting a service-role client. The service-role key never reaches the
browser.

This app's Vercel URLs aren't registered with Google, so on Vercel the sign-in takes the same
detour Treendr's own preview deployments take: `/auth/google` sends the user to Google with
Treendr's production `/auth/callback` as the redirect, and Treendr relays the ID token back to this
app's `/auth/callback`, which checks the state cookie it set at the start and signs in with
`signInWithIdToken` (`src/lib/auth-relay.ts`). Treendr only relays to hosts on its allowlist
(`treendr-chains.vercel.app` and `treendr-chains-*-hyperstella.vercel.app`). On localhost the
normal Google button is used.

## Data

The chains live in the tables `supabase/observability.sql` (Treendr repo) creates:
`prompt_chains`, `prompt_chain_steps` (one row per step, ordered by `position`), `prompt_chain_mix`
(the share of Treendr uploads each chain gets; set in the admin panel), `llm_models` and
`llm_providers`. This repo's `supabase/chains_tool.sql` adds:

- a third step `kind`, `text`, for the middle of longer chains. The tool sets kinds from the
  order: step 1 is `describe` (sees the photo), the last step is `write` (its reply is the result;
  Treendr parses it as the profile), the rest are `text`. Reordering recomputes them, so Treendr's
  own two-step upload pipeline keeps working on chains edited here.
- `prompt_chain_runs`: one row per run of a chain on a photo (who, which chain, the photo, the
  final reply, every step's reply with model and latency, status and error).
- `kind = 'chain'` in `generation_requests`, so runs are also logged there and in `llm_responses`
  (one row per model call), where the admin panel's Requests and Responses pages show them.

Reordering swaps a step with its neighbour, then renumbers 1..n in two passes
(`setOrder` in `src/lib/chains.ts`), because `(chain_id, position)` is unique.

## Running a chain

`POST /api/run` takes a chain id and a photo (an upload, stored under `chain-runs/` in the
`captioned-images` bucket, or the URL of a tree already on Treendr) and streams newline-delimited
JSON back while it runs: one event per step start, each text delta, each step's finished reply,
then `done` with the run id. Step 1 gets the photo and its message; every later step gets the
previous reply as `{{input}}` (also `{{notes}}`), plus `{{spot}}` and `{{prompts}}`. If step 1
answers `NO_TREE` or `NOT_SUITABLE` (Treendr's own sentinels), the chain stops and says why.

Models run through the OpenAI-compatible Chat Completions API (`src/lib/llm.ts`): Vercel AI
Gateway with the deployment's OIDC token (no key), Google's Gemini API with `GEMINI_API_KEY`, or a
local Ollama. Each step's model comes from the database; `LLM_PROVIDER` in the environment
overrides it (local development).

## Setup

```bash
npm install
cp .env.example .env.local   # fill in the values below
npm run dev
```

| Variable | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The Supabase project (the same one as Treendr) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only; handed out after the superadmin check |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Treendr's Google OAuth client |
| `GEMINI_API_KEY` (optional) | Lets steps on the Gemini provider run; also the local default |
| `LLM_PROVIDER` (optional) | `ollama`, `gemini` or `gateway`: run every step there, ignoring the step's model |
| `GOOGLE_RELAY_ORIGIN` (optional) | Where sign-in detours through on Vercel; defaults to Treendr production |

Then run `supabase/chains_tool.sql` in the Supabase SQL editor (once).
