import { SEMANTIC_THRESHOLD, normalize, tokenize, type SimResult } from "./sim-cache.mjs";
import type { LiveResult } from "./live";

export type Mode = "sim" | "live";

/** One request in the playground, from either mode. */
export interface Turn {
  id: number;
  prompt: string;
  mode: Mode;
  /** Model name sent to a live gateway. */
  model?: string;
  status: "pending" | "done" | "error";
  sim?: SimResult;
  live?: LiveResult;
  error?: string;
}

export type Outcome = "exact" | "semantic" | "cached" | "refused" | "miss";

export type StageKey = "normalize" | "exact" | "semantic" | "guardrails" | "origin";

/**
 * pass: ran and let the request through. hit: answered the request.
 * miss: ran and found nothing. refused: blocked a reuse. run: the model was called.
 * skip: never reached. unknown: the gateway response does not say.
 */
export type StageState = "pass" | "hit" | "miss" | "refused" | "run" | "skip" | "unknown";

export interface Stage {
  key: StageKey;
  name: string;
  state: StageState;
  detail: string;
}

export const STAGE_NAMES: Record<StageKey, string> = {
  normalize: "Normalize",
  exact: "Exact lookup",
  semantic: "Semantic lookup",
  guardrails: "Guardrails",
  origin: "Model",
};

export const usd = (n: number) => (n === 0 ? "$0" : n < 0.01 ? `$${n.toFixed(6)}` : `$${n.toFixed(4)}`);

export const ms = (n: number) => (n < 10 ? `${n.toFixed(2)} ms` : `${Math.round(n).toLocaleString("en-US")} ms`);

export function simOutcome(r: SimResult): Outcome {
  if (r.tier === "c1_exact") return "exact";
  if (r.tier === "c2_semantic") return "semantic";
  if (r.guardrail) return "refused";
  return "miss";
}

export function liveOutcome(r: LiveResult): Outcome {
  if (r.tier === "c1_exact") return "exact";
  if (r.tier === "c2_semantic") return "semantic";
  if (r.tier === "cached") return "cached";
  return "miss";
}

export const OUTCOME_LABEL: Record<Outcome, string> = {
  exact: "Exact hit",
  semantic: "Semantic hit",
  cached: "Cache hit",
  refused: "Reuse refused",
  miss: "Miss · sent to model",
};

/** The decision path of one simulated request. Every value comes from the simulator's result. */
export function simStages(prompt: string, r: SimResult): Stage[] {
  const out = simOutcome(r);
  const key = normalize(prompt);
  const stages: Stage[] = [{ key: "normalize", name: STAGE_NAMES.normalize, state: "pass", detail: key }];

  if (out === "exact") {
    stages.push({ key: "exact", name: STAGE_NAMES.exact, state: "hit", detail: "Identical normalized prompt in cache" });
    stages.push({ key: "semantic", name: STAGE_NAMES.semantic, state: "skip", detail: "Not needed" });
    stages.push({ key: "guardrails", name: STAGE_NAMES.guardrails, state: "skip", detail: "Not needed for an identical prompt" });
    stages.push({ key: "origin", name: STAGE_NAMES.origin, state: "skip", detail: "Not called" });
    return stages;
  }

  stages.push({ key: "exact", name: STAGE_NAMES.exact, state: "miss", detail: "No identical prompt cached" });

  if (!r.matchedPrompt) {
    stages.push({ key: "semantic", name: STAGE_NAMES.semantic, state: "miss", detail: "Nothing cached to compare with" });
  } else if (r.similarity >= SEMANTIC_THRESHOLD) {
    stages.push({
      key: "semantic",
      name: STAGE_NAMES.semantic,
      state: "hit",
      detail: `Candidate found · similarity ${r.similarity.toFixed(2)} ≥ ${SEMANTIC_THRESHOLD.toFixed(2)}`,
    });
  } else {
    stages.push({
      key: "semantic",
      name: STAGE_NAMES.semantic,
      state: "miss",
      detail: `Closest is ${r.similarity.toFixed(2)}, below ${SEMANTIC_THRESHOLD.toFixed(2)}`,
    });
  }

  if (out === "semantic") {
    stages.push({ key: "guardrails", name: STAGE_NAMES.guardrails, state: "pass", detail: "Numbers, negation and direction match" });
    stages.push({ key: "origin", name: STAGE_NAMES.origin, state: "skip", detail: "Not called" });
  } else if (out === "refused") {
    stages.push({ key: "guardrails", name: STAGE_NAMES.guardrails, state: "refused", detail: r.guardrail ?? "Refused" });
    stages.push({ key: "origin", name: STAGE_NAMES.origin, state: "run", detail: "Answered by the model, then cached" });
  } else {
    stages.push({ key: "guardrails", name: STAGE_NAMES.guardrails, state: "skip", detail: "No candidate to check" });
    stages.push({ key: "origin", name: STAGE_NAMES.origin, state: "run", detail: "Answered by the model, then cached" });
  }
  return stages;
}

/**
 * The decision path of one live request, limited to what the gateway's
 * response reports (sunborn_cached and sunborn_tier). Anything it does not
 * report is marked unknown rather than guessed.
 */
export function liveStages(r: LiveResult): Stage[] {
  const normalizeStage: Stage = { key: "normalize", name: STAGE_NAMES.normalize, state: "pass", detail: "Canonicalized by the gateway" };
  switch (r.tier) {
    case "c1_exact":
      return [
        normalizeStage,
        { key: "exact", name: STAGE_NAMES.exact, state: "hit", detail: "sunborn_tier: c1_exact" },
        { key: "semantic", name: STAGE_NAMES.semantic, state: "skip", detail: "Not needed" },
        { key: "guardrails", name: STAGE_NAMES.guardrails, state: "skip", detail: "Not needed for an identical prompt" },
        { key: "origin", name: STAGE_NAMES.origin, state: "skip", detail: "Not called" },
      ];
    case "c2_semantic":
      return [
        normalizeStage,
        { key: "exact", name: STAGE_NAMES.exact, state: "miss", detail: "No identical prompt cached" },
        { key: "semantic", name: STAGE_NAMES.semantic, state: "hit", detail: "sunborn_tier: c2_semantic · score not reported" },
        { key: "guardrails", name: STAGE_NAMES.guardrails, state: "pass", detail: "Verified before serving" },
        { key: "origin", name: STAGE_NAMES.origin, state: "skip", detail: "Not called" },
      ];
    case "cached":
      return [
        normalizeStage,
        { key: "exact", name: STAGE_NAMES.exact, state: "unknown", detail: "Tier not reported" },
        { key: "semantic", name: STAGE_NAMES.semantic, state: "unknown", detail: "Tier not reported" },
        { key: "guardrails", name: STAGE_NAMES.guardrails, state: "unknown", detail: "Not reported" },
        { key: "origin", name: STAGE_NAMES.origin, state: "skip", detail: "Not called · sunborn_cached: true" },
      ];
    default:
      return [
        normalizeStage,
        { key: "exact", name: STAGE_NAMES.exact, state: "miss", detail: "No identical prompt cached" },
        { key: "semantic", name: STAGE_NAMES.semantic, state: "unknown", detail: "No reusable answer" },
        { key: "guardrails", name: STAGE_NAMES.guardrails, state: "unknown", detail: "Response does not say if a candidate was refused" },
        { key: "origin", name: STAGE_NAMES.origin, state: "run", detail: "sunborn_tier: origin · answer now cached" },
      ];
  }
}

export interface TokenDiff {
  /** Tokens of the prompt, each flagged when it is not in the other prompt. */
  tokens: { text: string; changed: boolean }[];
}

/**
 * Marks which words differ between two prompts, for showing why a guardrail
 * refused. Purely a view of the two strings; it scores nothing.
 */
export function diffTokens(a: string, b: string): { a: TokenDiff; b: TokenDiff } {
  const ta = tokenize(a);
  const tb = tokenize(b);
  const sa = new Set(ta);
  const sb = new Set(tb);
  const view = (raw: string, other: Set<string>): TokenDiff => ({
    tokens: raw
      .split(/(\s+)/)
      .filter((t) => t.length)
      .map((t) => {
        if (/^\s+$/.test(t)) return { text: t, changed: false };
        const norm = tokenize(t);
        const changed = norm.length > 0 && norm.some((w) => !other.has(w));
        return { text: t, changed };
      }),
  });
  return { a: view(a, sb), b: view(b, sa) };
}

export { SEMANTIC_THRESHOLD };
