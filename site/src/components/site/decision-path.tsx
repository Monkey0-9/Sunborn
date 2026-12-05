"use client";

import * as React from "react";
import { Icon } from "./icons";
import { SEMANTIC_THRESHOLD, diffTokens, type Outcome, type Stage, type StageState } from "@/lib/decision";
import { normalize } from "@/lib/sim-cache.mjs";

/**
 * The cache decision, drawn as the path a request takes through the stages.
 * It only renders what the result carries: in simulation that includes the
 * closest cached prompt and its similarity; for a live gateway it is the tier.
 */
export interface DecisionView {
  mode: "sim" | "live";
  outcome: Outcome;
  stages: Stage[];
  prompt: string;
  matchedPrompt?: string | null;
  similarity?: number | null;
  guardrail?: string | null;
  naiveWouldReuse?: boolean;
  /** Fields straight from a live response, shown verbatim. */
  reported?: { label: string; value: string }[];
}

const STATE_WORD: Record<StageState, string> = {
  pass: "passed",
  hit: "match",
  miss: "no match",
  refused: "refused",
  run: "called",
  skip: "skipped",
  unknown: "not reported",
};

function endIndex(stages: Stage[]) {
  let end = 0;
  stages.forEach((s, i) => {
    if (s.state !== "skip") end = i;
  });
  return end;
}

export function DecisionPath({ view, animate = true, compact = false }: { view: DecisionView; animate?: boolean; compact?: boolean }) {
  const end = endIndex(view.stages);
  const n = view.stages.length;
  const served = view.outcome === "exact" || view.outcome === "semantic" || view.outcome === "cached";
  return (
    <div
      className="dp"
      data-outcome={view.outcome}
      data-animate={animate ? "" : undefined}
      data-compact={compact ? "" : undefined}
      style={{ "--end": end, "--n": n } as React.CSSProperties}
    >
      <ol className="dp-track" aria-label="Decision path">
        <span className="dp-rail" aria-hidden="true">
          <span className="dp-rail-fill" />
          <span className="dp-particle" />
        </span>
        {view.stages.map((s, i) => (
          <li
            key={s.key}
            className="dp-stage"
            data-state={s.state}
            data-end={i === end ? "" : undefined}
            style={{ "--i": i } as React.CSSProperties}
          >
            {i < n - 1 ? <span className="dp-seg" data-on={i < end ? "" : undefined} aria-hidden="true" /> : null}
            <span className="dp-node" aria-hidden="true">
              <StageGlyph state={s.state} />
              {i === end && view.outcome === "exact" ? <span className="dp-ping" /> : null}
              {animate ? <StageFx state={s.state} end={i === end} served={served} /> : null}
            </span>
            <span className="dp-text">
              <b>{s.name}</b>
              <span className="dp-state">{STATE_WORD[s.state]}</span>
              {compact ? null : <span className="dp-detail">{s.detail}</span>}
            </span>
            <span className="sr-only">
              {s.name}: {STATE_WORD[s.state]}. {s.detail}.
            </span>
          </li>
        ))}
      </ol>
      {compact ? null : <DecisionDetail view={view} served={served} />}
    </div>
  );
}

/** One-shot effects on a node: a burst when an answer is served, a shock
 * when reuse is refused, rings when the model is called. */
function StageFx({ state, end, served }: { state: StageState; end: boolean; served: boolean }) {
  if (end && served && state === "hit") {
    return (
      <span className="dp-burst">
        {Array.from({ length: 10 }, (_, k) => (
          <i key={k} style={{ "--a": `${k * 36 + (k % 2) * 12}deg`, "--r": `${k % 2 ? 26 : 38}px` } as React.CSSProperties} />
        ))}
      </span>
    );
  }
  if (state === "refused") return <span className="dp-shock" />;
  if (end && state === "run") {
    return (
      <span className="dp-rings">
        <i />
        <i />
      </span>
    );
  }
  return null;
}

function StageGlyph({ state }: { state: StageState }) {
  if (state === "hit") return <Icon name="bolt" size={11} stroke={2} />;
  if (state === "pass") return <Icon name="check" size={11} stroke={2.4} />;
  if (state === "refused") return <Icon name="x" size={11} stroke={2.4} />;
  if (state === "run") return <span className="dp-core" />;
  if (state === "unknown") return <span className="dp-q-mark">?</span>;
  return null;
}

function DecisionDetail({ view, served }: { view: DecisionView; served: boolean }) {
  if (view.mode === "live") {
    return (
      <div className="dp-detail-box" data-kind="live">
        <dl className="dp-reported">
          {(view.reported ?? []).map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd className="mono">{r.value}</dd>
            </div>
          ))}
        </dl>
        <p className="dp-note">
          The gateway&apos;s chat endpoint reports the tier, not the similarity score or guardrail checks, so those are not
          shown.
        </p>
      </div>
    );
  }

  if (view.outcome === "exact") {
    return (
      <div className="dp-detail-box" data-kind="exact">
        <div className="dp-keys">
          <KeyRow label="Incoming" text={view.prompt} k={normalize(view.prompt)} />
          <span className="dp-eq" aria-hidden="true">
            ≡
          </span>
          <KeyRow label="Cached" text={view.matchedPrompt ?? view.prompt} k={normalize(view.matchedPrompt ?? view.prompt)} />
        </div>
        <p className="dp-note">Both normalize to the same key, so the stored answer is returned immediately.</p>
      </div>
    );
  }

  if (!view.matchedPrompt) {
    return (
      <div className="dp-detail-box" data-kind="empty">
        <p className="dp-note">
          Nothing was cached yet, so the path continues to the model. Its answer is stored for the next exact or reworded
          request.
        </p>
      </div>
    );
  }

  const sim = view.similarity ?? 0;
  const refused = view.outcome === "refused";
  const diff = refused ? diffTokens(view.prompt, view.matchedPrompt) : null;
  const kind = refused ? "refused" : served ? "semantic" : "weak";

  return (
    <div className="dp-detail-box" data-kind={kind}>
      <div className="dp-link">
        <QueryCard label="Incoming query" tokens={diff?.a.tokens} text={view.prompt} />
        <div className="dp-bridge" aria-hidden="true">
          <svg viewBox="0 0 40 44" preserveAspectRatio="none">
            <path d="M20 0 C 20 14, 20 30, 20 44" pathLength={1} />
          </svg>
          {refused ? (
            <span className="dp-break">
              <Icon name="x" size={10} stroke={2.6} />
            </span>
          ) : null}
        </div>
        <QueryCard label={served ? "Matched cached query" : "Closest cached query"} tokens={diff?.b.tokens} text={view.matchedPrompt} />
      </div>
      <Meter value={sim} threshold={SEMANTIC_THRESHOLD} state={kind} />
      {refused ? (
        <div className="dp-refusal" role="note">
          <b>{view.guardrail}</b>
          <span>
            Similar enough to be a candidate, but the highlighted words change the meaning.
            {view.naiveWouldReuse ? " A similarity-only cache would have served the cached answer here." : ""} The request went
            to the model instead.
          </span>
        </div>
      ) : served ? (
        <p className="dp-note">Above the threshold and every guardrail passed, so the cached answer was reused.</p>
      ) : (
        <p className="dp-note">Not similar enough to reuse. The path continues to the model.</p>
      )}
    </div>
  );
}

function KeyRow({ label, text, k }: { label: string; text: string; k: string }) {
  return (
    <div className="dp-keyrow">
      <span className="dp-label">{label}</span>
      <span className="dp-raw">“{text}”</span>
      <code className="dp-key">{k}</code>
    </div>
  );
}

function QueryCard({ label, text, tokens }: { label: string; text: string; tokens?: { text: string; changed: boolean }[] }) {
  return (
    <div className="dp-query">
      <span className="dp-label">{label}</span>
      <p>
        {tokens
          ? tokens.map((t, i) => (t.changed ? <mark key={i}>{t.text}</mark> : <React.Fragment key={i}>{t.text}</React.Fragment>))
          : text}
      </p>
    </div>
  );
}

function Meter({ value, threshold, state }: { value: number; threshold: number; state: string }) {
  return (
    <div className="dp-meter" data-state={state}>
      <div className="dp-meter-head">
        <span className="dp-label">Similarity</span>
        <span className="mono">
          <b>{value.toFixed(2)}</b>
          <span className="muted"> / threshold {threshold.toFixed(2)}</span>
        </span>
      </div>
      <div
        className="dp-meter-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={value}
        aria-label={`Similarity ${value.toFixed(2)}, threshold ${threshold.toFixed(2)}`}
      >
        <span className="dp-meter-fill" style={{ "--v": value } as React.CSSProperties} />
        <span className="dp-meter-tick" style={{ left: `${threshold * 100}%` }} />
      </div>
    </div>
  );
}
