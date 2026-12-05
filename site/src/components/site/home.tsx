"use client";

import * as React from "react";
import LongExposure, { type LxCase, type LxFaq, type LxService, type LxStep } from "@/components/template/long-exposure";
import { Icon } from "./icons";
import { FieldCanvas } from "@/components/template/field";
import { useInView, useReducedMotion } from "./hooks";
import { usePlayground } from "./use-playground";
import { Composer, TurnView } from "./conversation";
import { SCENARIOS } from "@/lib/scenarios";
import { BASE_PATH, REPO_URL, blob } from "@/lib/site";

const PLAYGROUND = `${BASE_PATH}/playground/`;

/*
 * Every figure on this page comes from a result file in the repository:
 *   benchmarks/results/gateway_performance_run.json
 *   research/results/adversarial_run.json
 *   research/results/heldout_generalization_run.json
 *   benchmarks/results/competitive_benchmark_run.json
 * The "Built with" marquee lists only what this repository uses: Cargo.toml,
 * deploy/ (compose, k8s, helm), formal/ (TLA+), site/ and sdk/typescript.
 */

// What Sunborn is built with, for the marquee. Each one is in this repository.
const STACK = [
  "Rust",
  "Tokio",
  "Axum",
  "Qdrant",
  "DragonflyDB",
  "PostgreSQL",
  "Ed25519",
  "TLA+",
  "Kubernetes",
  "Helm",
  "Next.js",
  "TypeScript",
];


const SERVICES: LxService[] = [
  {
    title: "Exact cache",
    description: "Identical requests, answered from memory.",
    points: [
      "Whitespace, Unicode and the JSON body are canonicalized (RFC 8785)",
      "In-memory tier first, Dragonfly behind it",
      "No embedding and no model call on a match",
    ],
    flow: ["Request", "Canonicalize", "C1 exact", "Response"],
    metric: "L1 tier: 2.5M gets/s in process",
    field: "sand",
  },
  {
    title: "Semantic cache",
    description: "Reworded requests, matched by meaning.",
    points: [
      "The prompt is embedded and its nearest neighbour found in Qdrant",
      "Similarity is checked against a calibrated bound",
      "A match is only a candidate until verification agrees",
    ],
    flow: ["Request", "Embed", "Qdrant", "Verify", "Response"],
    metric: "80.8% recall on 320 held-out pairs",
    field: "glacier",
  },
  {
    title: "Guardrails",
    description: "Similar is not the same.",
    points: [
      "Numbers, negation, dates, entities and quantifiers must match",
      "Mutating, financial and security prompts are revalidated",
      "Entries whose sources changed are invalidated",
    ],
    flow: ["Candidate", "Structure", "Risk", "Freshness", "Reuse or refuse"],
    metric: "0 of 30 adversarial traps reused",
    field: "redline",
  },
  {
    title: "Drop-in API",
    description: "Point the client you already have at it.",
    points: [
      "Speaks the OpenAI and Anthropic message formats",
      "Provider picked by model name: gpt-*, claude-*, gemini-*, grok-*",
      "Every response carries sunborn_cached and sunborn_tier",
    ],
    flow: ["Your app", "/v1/chat/completions", "Router", "Provider"],
    field: "dusk",
  },
];

const STEPS: LxStep[] = [
  {
    tag: "Stage 01",
    title: "Normalize",
    field: "glacier",
    days: [1, 1],
    description: "The request is canonicalized, so formatting differences don't create new cache keys.",
    deliverables: ["Whitespace and Unicode folded", "JSON body in canonical form", "One stable cache key"],
  },
  {
    tag: "Stage 02",
    title: "Exact lookup",
    field: "copper",
    days: [2, 2],
    description: "An identical key is served from memory or Dragonfly, with no model call.",
    deliverables: ["In-memory tier first", "Dragonfly behind it", "A hit returns at once"],
  },
  {
    tag: "Stage 03",
    title: "Semantic lookup",
    field: "dusk",
    days: [3, 3],
    description: "Otherwise Qdrant returns the nearest earlier prompt and how similar it is.",
    deliverables: ["Prompt embedding", "Nearest neighbour", "Similarity score"],
  },
  {
    tag: "Stage 04",
    title: "Guardrails",
    field: "redline",
    days: [4, 4],
    description: "A candidate is reused only if the structural checks and the risk bound agree.",
    deliverables: ["Structural fingerprint", "Risk and freshness", "A reason code on every decision"],
  },
  {
    tag: "Stage 05",
    title: "Model",
    field: "ember",
    days: [5, 5],
    description: "Anything else goes to the provider, and the new answer is stored for next time.",
    deliverables: ["Routed by model name", "Answer cached", "The next identical ask is an exact hit"],
  },
];

const CASES: LxCase[] = [
  {
    id: "adversarial",
    name: "Adversarial pairs",
    industry: "Safety",
    tagline: "39 prompt pairs built to fool a cache.",
    summary: "Plain cosine similarity reused 22 of 30 answers it should not have. The complete Sunborn pipeline reused none.",
    field: "redline",
    mark: 0,
    sections: [
      {
        label: "The set",
        lead: "30 pairs look alike but must not share an answer: flipped negations, shifted numbers, swapped entities, currencies and units, dates, security actions. 9 more are true paraphrases.",
        body: "Each strategy decides, pair by pair, whether to reuse the cached answer. Reusing on one of the 30 is a wrong reuse.",
      },
      {
        label: "Findings",
        lead: "Wrong reuses out of 30: cosine similarity 22, structural checks only 12, structural checks with conformal bounds 5, complete Sunborn 0.",
        body: "The price is recall. The complete pipeline also declined all 9 true paraphrases in this set: when it is unsure, it asks the model.",
      },
    ],
    results: [
      { value: 0, suffix: " / 30", label: "Wrong reuses, complete Sunborn" },
      { value: 22, suffix: " / 30", label: "Wrong reuses, cosine similarity" },
      { value: 0, suffix: " / 9", label: "Paraphrases reused in this set" },
    ],
    stack: ["research/results/adversarial_run.json"],
  },
  {
    id: "heldout",
    name: "Held-out benchmark",
    industry: "Safety",
    tagline: "320 pre-registered pairs across eight domains.",
    summary: "Precision 100% with no false reuse among 200 hard negatives, and 80.8% recall.",
    field: "glacier",
    mark: 2,
    serif: true,
    sections: [
      {
        label: "The set",
        lead: "320 pairs, 40 each from finance, healthcare, security, system administration, legal, DevOps, software engineering and general reasoning.",
        body: "The dataset informed the normalizer during development, so treat it as regression evidence rather than a clean test of generalization.",
      },
      {
        label: "Findings",
        lead: "97 correct reuses, 0 false reuses, 200 correct refusals and 23 missed reuses.",
        body: "Precision 100% (95% CI 96.2 to 100). Recall 80.8% (95% CI 72.9 to 86.9). False-positive rate 0% (95% CI 0 to 1.9).",
      },
    ],
    results: [
      { value: 0, suffix: " / 200", label: "False reuses" },
      { value: 100, suffix: "%", label: "Precision" },
      { value: 80.8, decimals: 1, suffix: "%", label: "Recall" },
    ],
    stack: ["research/results/heldout_generalization_run.json", "research/results/heldout_confusion_matrix.json"],
  },
  {
    id: "cost",
    name: "Cost benchmark",
    industry: "Cost",
    tagline: "25 queries, three strategies, one cost model.",
    summary: "A naive cosine cache saved 91.9% by answering the wrong question half the time. Sunborn saved 32.0% with no false hits.",
    field: "copper",
    mark: 3,
    sections: [
      {
        label: "The run",
        lead: "The same 25-query workload went through no cache, a naive cosine cache and the full Sunborn gateway, priced with one blended cost model of 850 tokens per query.",
      },
      {
        label: "Findings",
        lead: "Naive cosine cache: 92% hit rate, 52% false hits, 83.3% stale reads after a change, 91.9% net savings. Sunborn: 32% hit rate, no false hits, no stale reads, 32.0% net savings.",
        body: "Cheap and wrong is not savings. Savings are net of gateway overhead.",
      },
    ],
    results: [
      { value: 32, decimals: 1, suffix: "%", label: "Net savings" },
      { value: 0, suffix: "%", label: "False hits" },
      { value: 0, suffix: "%", label: "Stale reads" },
    ],
    stack: ["benchmarks/results/competitive_benchmark_run.json"],
  },
  {
    id: "gateway",
    name: "Gateway overhead",
    industry: "Performance",
    tagline: "5,000 sequential requests through the full stack.",
    summary: "13,241 requests per second, with a P50 of 0.070 ms and a P99 of 0.166 ms, in process.",
    field: "ember",
    mark: 1,
    sections: [
      {
        label: "The run",
        lead: "Requests pass API-key auth, routing, canonicalization and exact-cache admission, in process, with no TCP or TLS.",
      },
      {
        label: "Caveats",
        lead: "One machine: Windows 11, 20 logical cores, release build. A real deployment adds a network hop, TLS and often a proxy, and each of those adds latency.",
        body: "The L1 tier alone serves about 2.54 million gets per second on the same machine. Absolute values depend on hardware; the ratio between the two is the useful number.",
      },
    ],
    results: [
      { value: 13241, label: "Requests per second" },
      { value: 0.07, decimals: 3, suffix: " ms", label: "P50 overhead" },
      { value: 0.166, decimals: 3, suffix: " ms", label: "P99 overhead" },
    ],
    stack: ["benchmarks/results/gateway_performance_run.json", "crates/sunborn-gateway/tests/performance_test.rs"],
  },
];

const FAQ: LxFaq[] = [
  {
    question: "What does Sunborn do?",
    answer:
      "It is a gateway between your app and an LLM provider. Repeated prompts are answered from an exact cache, reworded ones from a semantic cache, and anything it can't safely reuse goes to the model.",
  },
  {
    question: "How is it different from a plain similarity cache?",
    answer:
      "A similarity score can't tell 5 km from 10 km, or “eat” from “don't eat”. Sunborn treats a close match as a candidate and checks numbers, negation, entities, dates, quantifiers, risk and freshness before reusing anything. On the adversarial set, plain cosine similarity reused 22 of 30 answers it should not have; Sunborn reused none.",
  },
  {
    question: "Do I have to change my code?",
    answer:
      "Point your OpenAI- or Anthropic-format client at the gateway. Responses keep their usual shape and add sunborn_cached and sunborn_tier.",
  },
  {
    question: "Is the playground real?",
    answer:
      "Simulation mode runs a simplified version of the decision in your browser: it folds case and punctuation and scores word overlap. Live mode sends your prompts to a gateway you run and shows only what that gateway reports.",
  },
  {
    question: "Which providers does it support?",
    answer: "The router picks the provider from the model name: gpt-* for OpenAI, claude-* for Anthropic, gemini-* for Google and grok-* for xAI.",
  },
  {
    question: "Can I run it myself?",
    answer:
      "Yes. Docker Compose brings up the gateway, Dragonfly, Qdrant and Postgres on one machine, and a Helm chart is in deploy/helm. The code is open source under the Apache 2.0 license.",
  },
];

const SERIF = '"Newsreader Variable","Newsreader","Iowan Old Style",Georgia,serif';
const SANS = '"Figtree Variable","Figtree",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

export function Home() {
  return (
    <LongExposure
      brand="Sunborn"
      ink="#121719"
      defaultTheme="light"
      themeSwitch={false}
      serif={SERIF}
      sans={SANS}
      height="auto"
      nav={[
        { label: "How it works", href: "#process" },
        { label: "Inside", href: "#services" },
        { label: "Evidence", href: "#cases" },
        { label: "FAQ", href: "#faq" },
        { label: "Playground", href: PLAYGROUND },
      ]}
      navCta={{ label: "Explore Playground", href: PLAYGROUND }}
      hero={{
        title: "Answer the same\nquestion once.",
        subtitle:
          "Sunborn is an open-source gateway between your app and the model. It serves repeated and reworded prompts from cache, and refuses to reuse an answer when a small change in wording changes the meaning.",
        primary: { label: "Explore Playground", href: PLAYGROUND },
        secondary: { label: "How it works", href: "#process" },
        word: "Sunborn",
        trust: "Open source · Rust · Apache 2.0",
      }}
      clientsTitle="Built with"
      clients={STACK}
      demo={<PlaygroundPreview />}
      services={{ kicker: "Inside the gateway", title: "Two caches.\nOne strict referee.", items: SERVICES }}
      process={{
        kicker: "How it works",
        title: "One request.\nFive stages.",
        steps: STEPS,
        scale: ["Request in", "Answer out"],
        link: { label: "Watch it decide in the playground", href: PLAYGROUND },
      }}
      work={{ kicker: "Evidence", title: "Measured.\nWith the caveats attached.", more: "All evidence" }}
      cases={CASES}
      casesPage={{
        title: "Don't take our word for it.\nRead the result files.",
        subtitle: "Every number on this site comes from a file in the repository. Here is what each run measured, and what it didn't.",
        pageSize: 4,
      }}
      insights={{
        kicker: "Docs",
        title: "Run it yourself.",
        items: [
          { title: "Quickstart: the whole stack on one machine", category: "Guide", read: "docs/QUICKSTART.md", href: blob("docs/QUICKSTART.md"), field: "moss" },
          { title: "Install and configure the gateway", category: "Guide", read: "docs/INSTALL.md", href: blob("docs/INSTALL.md"), field: "sand" },
          { title: "Where the project stands today", category: "Status", read: "docs/STATUS.md", href: blob("docs/STATUS.md"), field: "dusk" },
        ],
      }}
      faq={{ kicker: "FAQ", title: "Questions, answered.", items: FAQ }}
      cta={{
        title: "Send a prompt.\nThen send it in other words.",
        subtitle: "The playground runs in your browser with no key. Switch to Live mode to try a gateway you run yourself.",
        action: { label: "Explore Playground", href: PLAYGROUND },
        note: "No sign-up. In Simulation mode nothing leaves your browser.",
        field: "ember",
      }}
      footer={{
        tagline: "Semantic caching\nthat knows when not to.",
        columns: [
          {
            title: "Product",
            links: [
              { label: "Playground", href: PLAYGROUND },
              { label: "How it works", href: "#process" },
              { label: "Inside the gateway", href: "#services" },
              { label: "Evidence", href: "#cases" },
              { label: "FAQ", href: "#faq" },
            ],
          },
          {
            title: "Docs",
            links: [
              { label: "Quickstart", href: blob("docs/QUICKSTART.md") },
              { label: "Install", href: blob("docs/INSTALL.md") },
              { label: "Status", href: blob("docs/STATUS.md") },
            ],
          },
          {
            title: "Project",
            links: [
              { label: "Source code", href: REPO_URL },
              { label: "License", href: blob("LICENSE") },
            ],
          },
        ],
        socials: [{ kind: "github", href: REPO_URL }],
        copyright: "Sunborn · Apache License 2.0",
        credit: { label: "Design from a template by", name: "Kedhareswer", href: "https://kedhar.pages.dev" },
      }}
    />
  );
}

/* --------------------------------------------------- live playground preview */

/** The preview heading, typed out once when it scrolls into view. */
function TypedHeading({ lines }: { lines: string[] }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, "0px 0px -15% 0px", true);
  const reduced = useReducedMotion();
  const full = lines.join("\n");
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (reduced) {
      setN(full.length);
      return;
    }
    if (!inView) return;
    // Driven by elapsed time, so a busy frame skips ahead instead of slowing the typing.
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const i = Math.min(full.length, Math.floor((now - start) / 42));
      setN(i);
      if (i < full.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced, full]);
  const typed = full.slice(0, n);
  const done = n >= full.length;
  return (
    <h2 ref={ref} className="lx-h2 lx-serif typed" aria-label={lines.join(" ")}>
      {/* The full text holds the space so nothing below moves while typing. */}
      <span className="typed-ghost" aria-hidden="true">
        {lines.map((l, i) => (
          <React.Fragment key={i}>
            {i ? <br /> : null}
            {l}
          </React.Fragment>
        ))}
      </span>
      <span className="typed-text" aria-hidden="true">
        {typed.split("\n").map((l, i) => (
          <React.Fragment key={i}>
            {i ? <br /> : null}
            {l}
          </React.Fragment>
        ))}
        <i className="typed-caret" data-done={done ? "" : undefined} />
      </span>
    </h2>
  );
}

function PlaygroundPreview() {
  const pg = usePlayground({ persistLive: false });
  const reduced = useReducedMotion();
  const frameRef = React.useRef<HTMLDivElement>(null);
  const inView = useInView(frameRef, "0px 0px -25% 0px", true);
  const [draft, setDraft] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const started = React.useRef(false);
  const threadRef = React.useRef<HTMLDivElement>(null);

  // Play the first three tour steps once, typing them into the real composer.
  React.useEffect(() => {
    if (!inView || started.current) return;
    started.current = true;
    const tour = SCENARIOS.slice(0, 3).map((s) => s.prompt);
    if (reduced) {
      tour.forEach((p) => pg.send(p, { instant: true }));
      return;
    }
    let cancelled = false;
    const sleep = (t: number) => new Promise((r) => setTimeout(r, t));
    (async () => {
      await sleep(500);
      for (const p of tour) {
        for (let i = 1; i <= p.length; i++) {
          if (cancelled) return;
          setDraft(p.slice(0, i));
          await sleep(26);
        }
        await sleep(260);
        if (cancelled) return;
        setDraft("");
        await pg.send(p);
        await sleep(2200);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, reduced]);

  // Keep the start of the newest request in view.
  React.useEffect(() => {
    const el = threadRef.current;
    const last = el?.querySelector<HTMLElement>(".turn:last-child");
    if (el && last) el.scrollTo({ top: last.offsetTop - 20, behavior: reduced ? "auto" : "smooth" });
  }, [pg.turns, reduced]);

  const autoplaying = started.current && !touched && pg.turns.length < 3;
  const recent = pg.turns.slice(-2);

  return (
    <>
      <div className="lx-head lx-rv">
        <span className="lx-pill">The playground</span>
        <TypedHeading lines={["Watch the cache decide,", "one prompt at a time."]} />
        <p className="lx-lede">
          This is the real playground running in your browser. Ask a question, ask it again, then reword it, and follow the
          path each request takes.
        </p>
      </div>
      <FieldCanvas mode={1} field="noir" salt="sunborn-preview" live className="glass-stage lx-rv">
        <div className="window" ref={frameRef}>
          <div className="window-bar">
            <span className="window-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="window-title mono">sunborn / playground</span>
            <span className="pill" data-tone="sim">
              <i />
              Simulation
            </span>
          </div>
          <div className="window-body">
            <div className="window-thread" ref={threadRef} aria-live="polite">
              {recent.length === 0 ? (
                <div className="window-empty">
                  <span className="mono">cache: empty</span>
                  <p>The first request always goes to the model.</p>
                </div>
              ) : (
                recent.map((t) => (
                  <TurnView key={t.id} turn={t} latest={t.id === pg.turns[pg.turns.length - 1]?.id} animate={!reduced} pathOpen onAskAgain={(p) => pg.send(p)} />
                ))
              )}
            </div>
            <div className="window-compose">
              <div className="chips" role="group" aria-label="Try a prompt">
                {SCENARIOS.slice(0, 5).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="chip"
                    disabled={autoplaying || pg.pending}
                    onClick={() => {
                      setTouched(true);
                      pg.send(s.prompt);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <Composer
                label="Prompt for the preview playground"
                placeholder="Ask anything, then ask it again in other words"
                busy={pg.pending || autoplaying}
                value={draft}
                onChange={(v) => {
                  setTouched(true);
                  setDraft(v);
                }}
                onSend={(t) => {
                  setTouched(true);
                  pg.send(t);
                }}
                hint={<span className="mono">Simulated · no key · runs in this tab</span>}
              />
            </div>
          </div>
        </div>
      </FieldCanvas>
      <p className="preview-more lx-rv">
        <a className="lx-btn lx-btn-soft" href={PLAYGROUND}>
          Open the full playground
          <Icon name="arrow" size={15} />
        </a>
        <span>Live mode sends the same prompts through a gateway you run.</span>
      </p>
    </>
  );
}
