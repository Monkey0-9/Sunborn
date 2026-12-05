"use client";

import * as React from "react";
import { createSimulatedCache } from "@/lib/sim-cache.mjs";
import {
  DEFAULT_LIVE,
  checkHealth,
  fetchStackSnapshot,
  liveQuery,
  type LiveSettings,
  type StackSnapshot,
} from "@/lib/live";
import { simulatedAnswer } from "@/lib/scenarios";
import {
  liveOutcome,
  liveStages,
  ms,
  simOutcome,
  simStages,
  type Mode,
  type Outcome,
  type Turn,
} from "@/lib/decision";
import type { DecisionView } from "./decision-path";

const STORAGE_KEY = "sunborn-playground-live";

function loadLive(): LiveSettings {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_LIVE, ...JSON.parse(raw) };
  } catch {
    // storage unavailable: fall back to defaults
  }
  return DEFAULT_LIVE;
}

function saveLive(s: LiveSettings) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

export type Health = { state: "idle" | "checking" | "ok" | "fail"; detail?: string };

/** Brief pause so a simulated request visibly moves through its loading state. Not a latency figure. */
const SIM_SETTLE_MS = 320;

export function usePlayground({ persistLive = true }: { persistLive?: boolean } = {}) {
  const [mode, setModeState] = React.useState<Mode>("sim");
  const [live, setLive] = React.useState<LiveSettings>(DEFAULT_LIVE);
  const [health, setHealth] = React.useState<Health>({ state: "idle" });
  const [stack, setStack] = React.useState<StackSnapshot | null>(null);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const nextId = React.useRef(1);
  const cache = React.useMemo(() => createSimulatedCache({ answerFor: simulatedAnswer }), []);
  const liveRef = React.useRef(live);
  liveRef.current = live;

  React.useEffect(() => {
    const initial = persistLive ? loadLive() : DEFAULT_LIVE;
    if (persistLive) setLive(initial);
    let cancelled = false;
    checkHealth(initial).then(async (r) => {
      if (cancelled || !r.ok) return;
      setModeState("live");
      setHealth({ state: "ok", detail: r.detail });
      const snap = await fetchStackSnapshot(initial);
      if (!cancelled && snap) setStack(snap);
    });
    return () => {
      cancelled = true;
    };
  }, [persistLive]);

  const updateLive = React.useCallback(
    (patch: Partial<LiveSettings>) => {
      setLive((prev) => {
        const next = { ...prev, ...patch };
        if (persistLive) saveLive(next);
        return next;
      });
      setHealth({ state: "idle" });
    },
    [persistLive]
  );

  const patchTurn = (id: number, patch: Partial<Turn>) => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const pending = turns.some((t) => t.status === "pending");

  const send = React.useCallback(
    async (raw: string, opts: { instant?: boolean } = {}) => {
      const prompt = raw.trim();
      if (!prompt) return;
      const id = nextId.current++;
      if (mode === "sim") {
        // The decision is made now, so cache state follows the order prompts were sent.
        const result = cache.query(prompt);
        if (opts.instant) {
          setTurns((ts) => [...ts, { id, prompt, mode: "sim", status: "done", sim: result }]);
          return;
        }
        setTurns((ts) => [...ts, { id, prompt, mode: "sim", status: "pending" }]);
        await new Promise((r) => setTimeout(r, SIM_SETTLE_MS));
        patchTurn(id, { status: "done", sim: result });
        return;
      }
      const settings = liveRef.current;
      const model = settings.model || DEFAULT_LIVE.model;
      setTurns((ts) => [...ts, { id, prompt, mode: "live", model, status: "pending" }]);
      try {
        const result = await liveQuery(settings, prompt);
        patchTurn(id, { status: "done", live: result });
        void fetchStackSnapshot(settings).then((snap) => {
          if (snap) setStack(snap);
        });
      } catch (err) {
        patchTurn(id, { status: "error", error: err instanceof Error ? err.message : String(err) });
      }
    },
    [mode, cache]
  );

  const setMode = React.useCallback((m: Mode) => setModeState(m), []);

  const reset = React.useCallback(() => {
    cache.clear();
    setTurns([]);
  }, [cache]);

  const test = React.useCallback(async () => {
    setHealth({ state: "checking" });
    const r = await checkHealth(liveRef.current);
    setHealth({ state: r.ok ? "ok" : "fail", detail: r.detail });
  }, []);

  return { mode, setMode, live, updateLive, health, stack, test, turns, send, pending, reset };
}

export function outcomeOf(t: Turn): Outcome | null {
  if (t.status !== "done") return null;
  if (t.sim) return simOutcome(t.sim);
  if (t.live) return liveOutcome(t.live);
  return null;
}

export function latencyOf(t: Turn): number | null {
  return t.sim?.latencyMs ?? t.live?.latencyMs ?? null;
}

export function answerOf(t: Turn): string {
  return t.sim?.answer ?? t.live?.answer ?? "";
}

export function viewOf(t: Turn): DecisionView | null {
  if (t.status !== "done") return null;
  if (t.sim) {
    return {
      mode: "sim",
      outcome: simOutcome(t.sim),
      stages: simStages(t.prompt, t.sim),
      prompt: t.prompt,
      matchedPrompt: t.sim.matchedPrompt,
      similarity: t.sim.similarity,
      guardrail: t.sim.guardrail,
      naiveWouldReuse: t.sim.naiveWouldReuse,
    };
  }
  if (t.live) {
    const r = t.live;
    const reported = [
      { label: "sunborn_cached", value: String(r.outcome === "hit") },
      { label: "sunborn_tier", value: r.tier === "cached" ? "(not named)" : r.tier },
      { label: "Round trip", value: ms(r.latencyMs) },
    ];
    if (r.usage) reported.push({ label: "Tokens in / out", value: `${r.usage.prompt} / ${r.usage.completion}` });
    if (r.model) reported.push({ label: "Model", value: r.model });
    if (r.requestId) reported.push({ label: "Response id", value: r.requestId });
    return { mode: "live", outcome: liveOutcome(r), stages: liveStages(r), prompt: t.prompt, reported };
  }
  return null;
}

export function sessionStats(turns: Turn[]) {
  const done = turns.filter((t) => t.status === "done");
  const results = done.map((t) => ({ out: outcomeOf(t)!, lat: latencyOf(t) ?? 0, saved: (t.sim ?? t.live)!.savedUsd, cost: (t.sim ?? t.live)!.costUsd }));
  const hits = results.filter((r) => r.out === "exact" || r.out === "semantic" || r.out === "cached");
  const misses = results.filter((r) => r.out === "miss" || r.out === "refused");
  const avg = (xs: typeof results) => (xs.length ? xs.reduce((a, b) => a + b.lat, 0) / xs.length : null);
  return {
    total: results.length,
    hits: hits.length,
    hitRate: results.length ? Math.round((hits.length / results.length) * 100) : 0,
    saved: results.reduce((a, b) => a + b.saved, 0),
    spent: results.reduce((a, b) => a + b.cost, 0),
    avgHit: avg(hits),
    avgMiss: avg(misses),
    refused: results.filter((r) => r.out === "refused").length,
  };
}
