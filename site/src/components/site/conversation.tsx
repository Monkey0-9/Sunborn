"use client";

import * as React from "react";
import { Icon } from "./icons";
import { DecisionPath } from "./decision-path";
import { answerOf, latencyOf, outcomeOf, viewOf } from "./use-playground";
import { OUTCOME_LABEL, ms, type Turn } from "@/lib/decision";

export function TurnView({
  turn,
  latest,
  animate,
  onAskAgain,
  compact = false,
  pathOpen = false,
}: {
  turn: Turn;
  latest: boolean;
  animate: boolean;
  onAskAgain?: (prompt: string) => void;
  compact?: boolean;
  /** Start with the decision path shown (the home page preview). */
  pathOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(pathOpen);
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!latest) setOpen(false);
  }, [latest]);

  const outcome = outcomeOf(turn);
  const view = viewOf(turn);
  const latency = latencyOf(turn);
  const answer = answerOf(turn);
  const pathId = `path-${turn.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // clipboard blocked: nothing to do
    }
  };

  return (
    <article className="turn" data-status={turn.status} data-latest={latest ? "" : undefined} aria-busy={turn.status === "pending"}>
      <div className="turn-q">
        <span className="turn-who" aria-hidden="true">
          You
        </span>
        <p>{turn.prompt}</p>
      </div>

      <div className="turn-a">
        <span className="turn-who turn-who-s" aria-hidden="true">
          <i />
        </span>
        <div className="turn-body">
          {turn.status === "pending" ? (
            <div className="turn-loading" role="status">
              <span className="turn-loading-label">
                <span className="turn-spinner" aria-hidden="true" />
                {turn.mode === "sim" ? "Checking the cache" : `Waiting for your gateway · ${turn.model}`}
              </span>
              <span className="turn-beam" aria-hidden="true">
                <i />
              </span>
              <span className="shimmer" style={{ width: "86%" }} />
              <span className="shimmer" style={{ width: "62%" }} />
            </div>
          ) : null}

          {turn.status === "error" ? (
            <div className="turn-error" role="alert">
              <b>The request did not complete.</b>
              <span>{turn.error}</span>
            </div>
          ) : null}

          {turn.status === "done" && outcome ? (
            <>
              <header className="turn-meta">
                <span className="pill" data-tone={outcome}>
                  <i />
                  {OUTCOME_LABEL[outcome]}
                </span>
                {latency !== null ? (
                  <span className="mono turn-lat" title={turn.mode === "sim" ? "Simulated latency, illustrative" : "Round trip measured in your browser"}>
                    {ms(latency)}
                    {turn.mode === "sim" ? <span className="muted"> sim</span> : null}
                  </span>
                ) : null}
                <span className="turn-src">{turn.mode === "sim" ? "Simulated in your browser" : "Live gateway"}</span>
              </header>
              <p className="turn-answer">{answer || <span className="muted">(empty response)</span>}</p>
              {compact ? null : (
                <div className="turn-actions">
                  <button type="button" className="icon-btn" onClick={copy} aria-label="Copy answer">
                    <Icon name={copied ? "check" : "copy"} size={14} />
                    {copied ? "Copied" : "Copy"}
                  </button>
                  {onAskAgain ? (
                    <button type="button" className="icon-btn" onClick={() => onAskAgain(turn.prompt)}>
                      <Icon name="redo" size={14} />
                      Ask again
                    </button>
                  ) : null}
                  <button type="button" className="icon-btn" aria-expanded={open} aria-controls={pathId} onClick={() => setOpen((o) => !o)}>
                    <Icon name="layers" size={14} />
                    {open ? "Hide decision path" : "Decision path"}
                  </button>
                </div>
              )}
              {view && (open || compact) ? (
                <div id={pathId} className="turn-path">
                  <DecisionPath view={view} animate={animate} />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function Composer({
  onSend,
  busy,
  placeholder,
  label,
  hint,
  autoFocus = false,
  value: controlled,
  onChange,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  placeholder: string;
  label: string;
  hint?: React.ReactNode;
  autoFocus?: boolean;
  value?: string;
  onChange?: (v: string) => void;
}) {
  const [own, setOwn] = React.useState("");
  const value = controlled ?? own;
  const setValue = onChange ?? setOwn;
  const ref = React.useRef<HTMLTextAreaElement>(null);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [value]);

  const submit = () => {
    if (!value.trim() || busy) return;
    onSend(value);
    setValue("");
  };

  return (
    <form
      className="composer"
      data-busy={busy ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="sr-only" htmlFor="composer-input">
        {label}
      </label>
      <textarea
        id="composer-input"
        ref={ref}
        rows={1}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="composer-foot">
        <span className="composer-hint">{hint}</span>
        <button type="submit" className="composer-send" disabled={!value.trim() || busy} aria-label="Send prompt">
          {busy ? <span className="turn-spinner" aria-hidden="true" /> : <Icon name="arrow-up" size={16} stroke={2} />}
        </button>
      </div>
    </form>
  );
}
