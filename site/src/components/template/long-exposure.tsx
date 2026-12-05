"use client"

// Adapted for Sunborn from the Long Exposure Agency Template by Kedhareswer
// Naidu (https://kedhar.pages.dev), used under the MIT License:
//
//   Copyright (c) Kedhareswer Naidu
//   Permission is hereby granted, free of charge, to any person obtaining a
//   copy of this software and associated documentation files (the "Software"),
//   to deal in the Software without restriction, including without limitation
//   the rights to use, copy, modify, merge, publish, distribute, sublicense,
//   and/or sell copies of the Software, and to permit persons to whom the
//   Software is furnished to do so, subject to the following conditions: the
//   above copyright notice and this permission notice shall be included in all
//   copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
//   "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
//
// Sunborn changes: the agency sample content and defaults, the booking dialog,
// the testimonials and star ratings are gone; the marquee shows plain labels;
// the process timeline,
// the work section and the footer take their wording from props; a `demo`
// slot holds the live playground preview; a #section in the URL is honoured
// on load.
//
// What is left: a full-screen pale page, a quiet serif, ink buttons, and every
// picture a long-exposure blur of some landscape that was never photographed.
// Three pages behind one nav, switched in place: home (hero over a live prism,
// a marquee, counting stats, a tabbed panel, a process timeline, a work
// section, docs cards, FAQ), the case grid with *Load more*, and a case page
// with a back and next button.
//
// The pictures are drawn in WebGL2: one shared offscreen context paints every
// card, banner and the hero into its own 2D canvas. Nothing loads at runtime:
// no images, no fonts, no fetches.
import * as React from "react"
import {
  FieldCanvas,
  clamp,
  hashStr,
  useReducedMotion,
  type FieldPreset,
  type LxField,
} from "./field"
import { reveal } from "@/lib/reveal"

export { FieldCanvas, type FieldPreset, type LxField }

/* ------------------------------------------------------------------ types */

export type LxLink = { label: string; href?: string }
export type LxStat = { value: number; prefix?: string; suffix?: string; decimals?: number; label: string }
export type LxSection = { label: string; lead: string; body?: string }
export type LxCase = {
  /** Stable id. `#case:<id>` links straight to the case page. */
  id: string
  name: string
  industry: string
  /** One line under the title on the case page. */
  tagline: string
  /** The card text on the grid. */
  summary: string
  field?: LxField
  /** Which drawn logo mark (0–5). Defaults to one picked from the name. */
  mark?: number
  /** Set the client's name in the serif instead of bold sans. */
  serif?: boolean
  sections?: LxSection[]
  results?: LxStat[]
  stack?: string[]
}
export type LxService = { title: string; description: string; points: string[]; flow: string[]; field?: LxField; metric?: string }
export type LxStep = { title: string; days: [number, number]; description: string; deliverables: string[]; tag?: string; field?: LxField }
export type LxInsight = { title: string; category: string; read: string; href?: string; field?: LxField }
export type LxFaq = { question: string; answer: string }
export type LxColumn = { title: string; links: LxLink[] }
export type SocialKind = "x" | "instagram" | "meta" | "linkedin" | "github"

export type LongExposureAgencyTemplateProps = {
  /** Word beside the dotted mark in the nav and footer. */
  brand?: string
  /** In-template hrefs: `#cases`, `#case:<id>`, `#home`, `#404`, or a home section (`#services`, `#process`, `#about`, `#work`, `#insights`, `#faq`). */
  nav?: LxLink[]
  navCta?: LxLink
  hero?: {
    title?: string
    subtitle?: string
    primary?: LxLink
    secondary?: LxLink
    /** The outlined word floating over the prism. Defaults to `brand`. */
    word?: string
    badge?: { title: string; text: string }
    trust?: string
  }
  clientsTitle?: string
  /** Names for the marquee. Each gets a drawn mark. */
  clients?: string[]
  stats?: LxStat[]
  services?: { kicker?: string; title?: string; items?: LxService[] }
  process?: { kicker?: string; title?: string; steps?: LxStep[]; scale?: [string, string]; link?: LxLink }
  /** Heading and button for the home page's work section. */
  work?: { kicker?: string; title?: string; more?: string }
  /** Rendered on the home page after the stats. */
  demo?: React.ReactNode
  /** Show the light/dark switch in the footer. */
  themeSwitch?: boolean
  cases?: LxCase[]
  casesPage?: { title?: string; subtitle?: string; pageSize?: number }
  insights?: { kicker?: string; title?: string; items?: LxInsight[] }
  faq?: { kicker?: string; title?: string; items?: LxFaq[] }
  cta?: { title?: string; subtitle?: string; action?: LxLink; note?: string; field?: LxField }
  footer?: { tagline?: string; columns?: LxColumn[]; socials?: { kind: SocialKind; href?: string }[]; copyright?: string; credit?: { label: string; name: string; href?: string } }
  /** Which page opens first. */
  initialPage?: "home" | "cases" | { case: string }
  /** CSS font-family for headings. */
  serif?: string
  /** CSS font-family for everything else. */
  sans?: string
  /** Button and ink colour in the light theme. */
  ink?: string
  defaultTheme?: "system" | "light" | "dark"
  /** Width of the content column. The page itself always fills the screen. */
  maxWidth?: string
  height?: string
  className?: string
}

type Theme = "light" | "dark"
type Page = { name: "home" } | { name: "cases" } | { name: "case"; id: string } | { name: "404" }
type Target =
  | { kind: "none" }
  | { kind: "external" }
  | { kind: "page"; page: Page; section?: string }

/* ------------------------------------------------------------------ logic */

// #region logic

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1)
  return 1 - Math.pow(1 - c, 3)
}

function countValue(target: number, t: number, decimals = 0): number {
  const f = Math.pow(10, decimals)
  return Math.round(target * easeOutCubic(t) * f) / f
}

function formatStat(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}



const SECTIONS = ["services", "process", "about", "clients", "stats", "demo", "work", "insights", "faq", "contact"]

function parseTarget(href: string | undefined, caseIds: string[]): Target {
  if (!href || href === "#") return { kind: "none" }
  if (!href.startsWith("#")) return { kind: "external" }
  const key = href.slice(1).toLowerCase()
  if (key === "home" || key === "top") return { kind: "page", page: { name: "home" } }
  if (key === "cases" || key === "case-studies") return { kind: "page", page: { name: "cases" } }
  if (key.startsWith("case:")) {
    const id = href.slice(6)
    return caseIds.includes(id) ? { kind: "page", page: { name: "case", id } } : { kind: "page", page: { name: "404" } }
  }
  if (SECTIONS.includes(key)) return { kind: "page", page: { name: "home" }, section: key }
  return { kind: "page", page: { name: "404" } }
}

function nextIndex(i: number, dir: number, n: number): number {
  if (n <= 0) return 0
  return (((i + dir) % n) + n) % n
}

function stepAt(days: [number, number][], day: number): number {
  for (let i = 0; i < days.length; i++) if (day >= days[i][0] && day <= days[i][1]) return i
  return days.length - 1
}
// #endregion logic

/* ------------------------------------------------------------------ defaults */

const DEFAULT_CASES: LxCase[] = []
const DEFAULT_SERVICES: LxService[] = []
const DEFAULT_STEPS: LxStep[] = []
const DEFAULT_INSIGHTS: LxInsight[] = []
const DEFAULT_FAQ: LxFaq[] = []
const DEFAULT_CLIENTS: string[] = []
const DEFAULT_STATS: LxStat[] = []

const DEFAULT_NAV: LxLink[] = []

const SERIF = '"Newsreader","Source Serif 4","Iowan Old Style","Charter","Bitstream Charter","Times New Roman",Times,serif'
const SANS = '"Figtree","Inter","Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif'


/* ------------------------------------------------------------------ hooks */


function useInView(ref: React.RefObject<Element | null>, margin = "0px 0px -10% 0px") {
  const [seen, setSeen] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin: margin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, seen, margin])
  return seen
}


/* ------------------------------------------------------------------ marks */

function DotMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg className={"lx-dots" + (className ? " " + className : "")} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="2.4" r="1.5" />
      <circle cx="13.6" cy="8" r="1.5" />
      <circle cx="8" cy="13.6" r="1.5" />
      <circle cx="2.4" cy="8" r="1.5" />
      <circle className="lx-dots-c" cx="8" cy="8" r="1.1" />
    </svg>
  )
}

// Six geometric client marks, all on a 24 grid in currentColor.
function ClientMark({ variant, size = 22 }: { variant: number; size?: number }) {
  const v = ((variant % 6) + 6) % 6
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {v === 0 ? (
        <>
          <rect x="2" y="9.2" width="20" height="5.6" rx="2.8" transform="rotate(45 12 12)" />
          <rect x="2" y="9.2" width="9" height="5.6" rx="2.8" transform="rotate(-45 12 12)" />
          <rect x="13" y="9.2" width="9" height="5.6" rx="2.8" transform="rotate(-45 12 12)" />
        </>
      ) : v === 1 ? (
        <path d="M12 1.5c1.2 4.6 2.4 6.6 6 7.6l4.5 1.1v3.6L18 14.9c-3.6 1-4.8 3-6 7.6-1.2-4.6-2.4-6.6-6-7.6l-4.5-1.1v-3.6L6 9.1c3.6-1 4.8-3 6-7.6Z" />
      ) : v === 2 ? (
        <path d="M3 3h12l6 6v12H9l-6-6V3Zm6 6v6h6V9H9Z" fillRule="evenodd" />
      ) : v === 3 ? (
        <>
          <path d="M11 2a9 9 0 0 0-9 9h9V2Z" />
          <path d="M13 2a9 9 0 0 1 9 9h-9V2Z" opacity=".75" />
          <path d="M2 13a9 9 0 0 0 9 9v-9H2Z" opacity=".75" />
          <path d="M13 13h9a9 9 0 0 1-9 9v-9Z" />
        </>
      ) : v === 4 ? (
        <path d="M12 2a10 10 0 1 0 9.4 13.4h-4.6A6 6 0 1 1 12 6V2Zm2 0v8h8A10 10 0 0 0 14 2Z" />
      ) : (
        <>
          <path d="M3 8.5 12 3l9 5.5-3.2 2L12 7 6.2 10.5 3 8.5Z" />
          <path d="M3 13.5 12 8l9 5.5-3.2 2L12 12l-5.8 3.5L3 13.5Z" opacity=".8" />
          <path d="M3 18.5 12 13l9 5.5L12 24 3 18.5Z" opacity=".6" />
        </>
      )}
    </svg>
  )
}

// A seeded abstract portrait: soft backdrop, head and shoulders.
function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const h = hashStr(name)
  const hues = [18, 200, 140, 330, 40, 260]
  const hue = hues[h % hues.length]
  const skin = ["#e8c4a6", "#c99674", "#8d5a3c", "#f0d5c0", "#b07a56"][(h >> 3) % 5]
  const hair = ["#2a1d17", "#5a3b25", "#1c1c1f", "#a8774a", "#d9c29a"][(h >> 6) % 5]
  const gid = "lx-av-" + (h % 100000)
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="lx-avatar" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={"hsl(" + hue + " 45% 72%)"} />
          <stop offset="1" stopColor={"hsl(" + ((hue + 40) % 360) + " 40% 38%)"} />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="16" fill={"url(#" + gid + ")"} />
      <path d="M5 32c1.4-6.4 5.6-9.4 11-9.4S25.6 25.6 27 32Z" fill={"hsl(" + ((hue + 180) % 360) + " 18% 22%)"} />
      <ellipse cx="16" cy="14.6" rx="5.4" ry="6.2" fill={skin} />
      <path d={(h & 1) === 0 ? "M10.4 14c-.4-5 2.4-7.6 5.8-7.6 3.6 0 6 2.6 5.4 7.4-1.2-2.6-3.2-3.8-5.8-3.8-2.4 0-4.2 1.4-5.4 4Z" : "M9.8 17c-1.6-6.6 1.6-10.6 6.2-10.6s7.6 3.6 6.4 10.6c-.6-3.8-2.6-6.2-6.4-6.2s-5.6 2.4-6.2 6.2Z"} fill={hair} />
    </svg>
  )
}

function Social({ kind }: { kind: SocialKind }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "x" ? (
        <>
          <path d="M4 4l16 16" />
          <path d="M20 4L4 20" />
        </>
      ) : kind === "instagram" ? (
        <>
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.2" cy="6.8" r=".6" fill="currentColor" />
        </>
      ) : kind === "github" ? (
        <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
      ) : kind === "meta" ? (
        <path d="M3 15.2c0-4 2-7.7 4.6-7.7 3.8 0 5.6 9 9 9 1.9 0 3.4-1.6 3.4-4 0-3.4-1.6-5-3.2-5-3 0-4.9 4.9-6.4 7.5-1.3 2.1-2.4 3.1-4 3.1C4.4 18.1 3 17 3 15.2Z" />
      ) : (
        <>
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="M8 10.5v6M8 7.5v.01M12 16.5v-3.5a2.5 2.5 0 0 1 5 0v3.5M12 10.5v6" />
        </>
      )}
    </svg>
  )
}

function Arrow({ dir = "right", size = 14 }: { dir?: "right" | "left" | "up" | "down"; size?: number }) {
  const rot = dir === "left" ? 180 : dir === "up" ? -90 : dir === "down" ? 90 : 0
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: "rotate(" + rot + "deg)" }} aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  )
}

/* ------------------------------------------------------------------ small parts */

function Lines({ text }: { text: string }) {
  const parts = text.split("\n")
  return (
    <>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {p}
          {i < parts.length - 1 ? <br /> : null}
        </React.Fragment>
      ))}
    </>
  )
}

function CountUp({ stat, start }: { stat: LxStat; start: boolean }) {
  const reduced = useReducedMotion()
  // Starts at the real value so the static HTML never shows a zero.
  const [t, setT] = React.useState(1)
  React.useEffect(() => {
    if (!start) return
    if (reduced) {
      setT(1)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const tick = () => {
      const p = (performance.now() - t0) / 1600
      setT(Math.min(1, p))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [start, reduced])
  const d = stat.decimals ?? 0
  return (
    <span className="lx-num" aria-label={(stat.prefix ?? "") + formatStat(stat.value, d) + (stat.suffix ?? "")}>
      <span aria-hidden="true">
        {stat.prefix}
        {formatStat(countValue(stat.value, t, d), d)}
        {stat.suffix}
      </span>
    </span>
  )
}

function Stats({ stats, className }: { stats: LxStat[]; className?: string }) {
  const ref = React.useRef(null as HTMLDivElement | null)
  const seen = useInView(ref)
  return (
    <div ref={ref} className={"lx-stats" + (className ? " " + className : "")}>
      {stats.map((s, i) => (
        <div key={i} className="lx-stat lx-rv">
          <CountUp stat={s} start={seen} />
          <p>{s.label}</p>
        </div>
      ))}
    </div>
  )
}

function Pill({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <span className={"lx-pill" + (dark ? " lx-pill-dark" : "")}>{children}</span>
}

function ClientLockup({ name, mark, serif, size = 22 }: { name: string; mark?: number; serif?: boolean; size?: number }) {
  return (
    <span className={"lx-lockup" + (serif ? " lx-lockup-serif" : "")} style={{ fontSize: size }}>
      <ClientMark variant={mark ?? hashStr(name)} size={Math.round(size * 1.05)} />
      <span>{name}</span>
    </span>
  )
}

/* ------------------------------------------------------------------ sections */

type Go = (href: string | undefined, e?: React.MouseEvent) => void

function NavLink({ link, go, className, current }: { link: LxLink; go: Go; className?: string; current?: boolean }) {
  return (
    <a href={link.href ?? "#"} className={className} aria-current={current ? "page" : undefined} onClick={(e) => go(link.href, e)}>
      {link.label}
    </a>
  )
}

function Brand({ name, go }: { name: string; go: Go }) {
  return (
    <a href="#home" className="lx-brand" onClick={(e) => go("#home", e)} aria-label={name + " home"}>
      <DotMark size={15} />
      <span className="lx-serif">{name}</span>
    </a>
  )
}

function CaseCard({ c, go, index }: { c: LxCase; go: Go; index: number }) {
  const [hot, setHot] = React.useState(false)
  return (
    <a
      href={"#case:" + c.id}
      className="lx-case lx-rv"
      style={{ animationDelay: (index % 2) * 70 + "ms" }}
      onClick={(e) => go("#case:" + c.id, e)}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
    >
      <FieldCanvas field={c.field} salt={c.id} live={hot} track className="lx-case-img">
        <span className="lx-case-tag">{c.industry}</span>
        <span className="lx-case-logo">
          <ClientLockup name={c.name} mark={c.mark} serif={c.serif} size={26} />
        </span>
      </FieldCanvas>
      <span className="lx-case-text">
        <span className="lx-case-sum">{c.summary}</span>
        <span className="lx-case-foot">
          <span>
            Read the study <Arrow size={12} />
          </span>
          <DotMark size={14} />
        </span>
      </span>
    </a>
  )
}

function Hero({ hero, word, go }: { hero: NonNullable<LongExposureAgencyTemplateProps["hero"]>; word: string; go: Go }) {
  // Sunborn: the picture fills the first screen, the copy sits on the light,
  // and the bottom fades into the page so the next section follows on.
  return (
    <section className="lx-hero lx-hero-full">
      <FieldCanvas mode={1} salt="prism" field="noir" live track className="lx-hero-vis lx-in">
        <span className="lx-hero-word lx-serif" data-word={word} aria-hidden="true">
          {word}
        </span>
        <div className="lx-hero-copy">
          {hero.badge ? (
            <span className="lx-glass lx-hero-badge lx-in">
              <DotMark size={16} />
              <span>
                <b>{hero.badge.title}</b>
                <small>{hero.badge.text}</small>
              </span>
            </span>
          ) : null}
          <h1 className="lx-h1 lx-serif lx-in" style={{ animationDelay: "60ms" }}>
            <Lines text={hero.title ?? ""} />
          </h1>
          <p className="lx-lede lx-in" style={{ animationDelay: "120ms" }}>
            {hero.subtitle}
          </p>
          <div className="lx-actions lx-in" style={{ animationDelay: "180ms" }}>
            {hero.primary ? (
              <a href={hero.primary.href} className="lx-btn" onClick={(e) => go(hero.primary?.href, e)}>
                {hero.primary.label}
              </a>
            ) : null}
            {hero.secondary ? (
              <a href={hero.secondary.href} className="lx-btn lx-btn-soft" onClick={(e) => go(hero.secondary?.href, e)}>
                {hero.secondary.label}
              </a>
            ) : null}
          </div>
        </div>
        {hero.trust ? <span className="lx-hero-trust">{hero.trust}</span> : null}
        <span className="lx-hero-hint" aria-hidden="true">
          Click to spin the light
        </span>
      </FieldCanvas>
    </section>
  )
}

function Marquee({ title, clients }: { title: string; clients: string[] }) {
  const row = clients.map((c, i) => (
    <span key={i} className="lx-tag">
      <DotMark size={12} />
      {c}
    </span>
  ))
  return (
    <section className="lx-clients" data-lx-sec="clients">
      <p className="lx-clients-title lx-rv">{title}</p>
      <div className="lx-marquee" role="img" aria-label={title + ": " + clients.join(", ")}>
        <div className="lx-marquee-track" aria-hidden="true">
          <div className="lx-marquee-set">{row}</div>
          <div className="lx-marquee-set">{row}</div>
        </div>
      </div>
    </section>
  )
}

function Head({ kicker, title, sub, align = "center" }: { kicker?: string; title: string; sub?: string; align?: "center" | "left" }) {
  return (
    <div className={"lx-head lx-rv" + (align === "left" ? " lx-head-left" : "")}>
      {kicker ? <Pill>{kicker}</Pill> : null}
      <h2 className="lx-h2 lx-serif">
        <Lines text={title} />
      </h2>
      {sub ? <p className="lx-lede">{sub}</p> : null}
    </div>
  )
}

function Flow({ nodes, k }: { nodes: string[]; k: number }) {
  return (
    <div className="lx-flow" key={k}>
      {nodes.map((n, i) => (
        <React.Fragment key={n + i}>
          <span className="lx-node" style={{ animationDelay: i * 90 + "ms" }}>
            <i />
            {n}
          </span>
          {i < nodes.length - 1 ? (
            <span className="lx-wire" style={{ animationDelay: i * 0.45 + "s" }}>
              <b />
            </span>
          ) : null}
        </React.Fragment>
      ))}
    </div>
  )
}

function Services({ kicker, title, items }: { kicker: string; title: string; items: LxService[] }) {
  const [active, setActive] = React.useState(0)
  const tabs = React.useRef([] as (HTMLButtonElement | null)[])
  const s = items[active] ?? items[0]
  if (!s) return null
  const onKey = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const n = nextIndex(active, dir, items.length)
    setActive(n)
    tabs.current[n]?.focus()
  }
  return (
    <section className="lx-section" data-lx-sec="services">
      <Head kicker={kicker} title={title} />
      <div className="lx-svc lx-rv">
        <div className="lx-svc-tabs" role="tablist" aria-label="Services" aria-orientation="vertical" onKeyDown={onKey}>
          {items.map((it, i) => (
            <button
              key={it.title}
              ref={(el) => {
                tabs.current[i] = el
              }}
              type="button"
              role="tab"
              aria-selected={i === active}
              tabIndex={i === active ? 0 : -1}
              className="lx-svc-tab"
              onClick={(e) => {
                if (i !== active) reveal(() => setActive(i), e)
              }}
            >
              <span className="lx-svc-n">{String(i + 1).padStart(2, "0")}</span>
              <span className="lx-svc-t">
                <b>{it.title}</b>
                <small>
                  <span>{it.description}</span>
                </small>
              </span>
              <Arrow size={13} />
            </button>
          ))}
        </div>
        <div className="lx-svc-panel" role="tabpanel" aria-label={s.title}>
          <FieldCanvas field={s.field} salt={"svc" + s.title} live track className="lx-svc-img">
            <Flow nodes={s.flow} k={active} />
            {s.metric ? <span className="lx-glass lx-svc-metric">{s.metric}</span> : null}
          </FieldCanvas>
          <ul className="lx-svc-points" key={active}>
            {s.points.map((p, i) => (
              <li key={p} style={{ animationDelay: i * 60 + "ms" }}>
                <DotMark size={12} />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Process({ kicker, title, steps, go, scale, link }: { kicker: string; title: string; steps: LxStep[]; go: Go; scale?: [string, string]; link?: LxLink }) {
  const ref = React.useRef(null as HTMLDivElement | null)
  const seen = useInView(ref)
  const reduced = useReducedMotion()
  const [active, setActive] = React.useState(0)
  const [auto, setAuto] = React.useState(true)
  const total = Math.max(1, ...steps.map((s) => s.days[1]))
  React.useEffect(() => {
    if (!seen || !auto || reduced || steps.length < 2) return
    const id = window.setInterval(() => setActive((a) => nextIndex(a, 1, steps.length)), 4800)
    return () => window.clearInterval(id)
  }, [seen, auto, reduced, steps.length])
  const rowRef = React.useRef(null as HTMLDivElement | null)
  React.useEffect(() => {
    // Keep the active stage visible when the row scrolls sideways on phones.
    const row = rowRef.current
    const btn = row?.children[active] as HTMLElement | undefined
    if (row && btn && row.scrollWidth > row.clientWidth) row.scrollTo({ left: btn.offsetLeft - row.offsetLeft, behavior: reduced ? "auto" : "smooth" })
  }, [active, reduced])
  const s = steps[active]
  if (!s) return null
  const pick = (i: number, e?: React.MouseEvent) => {
    const apply = () => {
      setAuto(false)
      setActive(i)
    }
    if (e && i !== active) reveal(apply, e)
    else apply()
  }
  const scrub = (e: React.PointerEvent) => {
    if (e.type === "pointermove" && !(e.buttons & 1)) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const day = Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * (total - 1)) + 1
    pick(stepAt(steps.map((x) => x.days), day))
  }
  return (
    <section className="lx-section" data-lx-sec="process">
      <Head kicker={kicker} title={title} />
      <div ref={ref} className="lx-proc lx-rv">
        <div ref={rowRef} className="lx-steps" style={{ "--lx-n": steps.length } as React.CSSProperties}>
          {steps.map((st, i) => (
            <button key={st.title} type="button" className="lx-step" data-on={i === active} aria-pressed={i === active} onClick={(e) => pick(i, e)}>
              <span className="lx-step-days">{st.tag ?? (st.days[0] === st.days[1] ? "Day " + st.days[0] : "Days " + st.days[0] + "–" + st.days[1])}</span>
              <b className="lx-serif">{st.title}</b>
              <span className="lx-step-bar">
                <i data-run={i === active && auto && seen && !reduced} />
              </span>
            </button>
          ))}
        </div>
        <FieldCanvas key={active} field={s.field} salt={"lx-stage-" + active} live className="lx-proc-panel">
          <div className="lx-proc-copy">
            <span className="lx-proc-n lx-serif">{String(active + 1).padStart(2, "0")}</span>
            <p className="lx-proc-lead lx-serif">{s.description}</p>
            <ul>
              {s.deliverables.map((d) => (
                <li key={d}>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2.5 7.5l3 3 6-7" />
                  </svg>
                  {d}
                </li>
              ))}
            </ul>
          </div>
          <div className="lx-proc-vis">
            <div className="lx-pv-top">
              <span>{scale ? scale[0] : "Day 1"}</span>
              <span>{scale ? scale[1] : "Day " + total}</span>
            </div>
            <div className="lx-pv-name">
              <small>{st_label(s, active, steps.length)}</small>
              <b className="lx-serif">{s.title}</b>
            </div>
            <div className="lx-tl" onPointerDown={scrub} onPointerMove={scrub} role="presentation" title="Drag along the timeline">
              {steps.map((st, i) => (
                <span
                  key={st.title}
                  className="lx-tl-seg"
                  data-on={i === active}
                  data-done={i < active}
                  style={{ left: ((st.days[0] - 1) / total) * 100 + "%", width: ((st.days[1] - st.days[0] + 1) / total) * 100 + "%" }}
                />
              ))}
            </div>
            {link ? (
              <a href={link.href} className="lx-link" onClick={(e) => go(link.href, e)}>
                {link.label} <Arrow size={12} />
              </a>
            ) : null}
          </div>
        </FieldCanvas>
      </div>
    </section>
  )
}

function st_label(s: LxStep, i: number, n: number): string {
  return (s.tag ?? "Step " + (i + 1)) + " of " + String(n).padStart(2, "0")
}

function Insights({ kicker, title, items, go }: { kicker: string; title: string; items: LxInsight[]; go: Go }) {
  return (
    <section className="lx-section" data-lx-sec="insights">
      <Head kicker={kicker} title={title} />
      <div className="lx-ins">
        {items.map((it, i) => (
          <a key={it.title} href={it.href ?? "#"} className="lx-ins-card lx-rv" style={{ animationDelay: i * 70 + "ms" }} onClick={(e) => go(it.href, e)}>
            <FieldCanvas field={it.field} salt={"ins" + it.title} className="lx-ins-img">
              <span className="lx-case-tag">{it.category}</span>
            </FieldCanvas>
            <b className="lx-serif">{it.title}</b>
            <span className="lx-ins-meta">
              {it.read}
              <Arrow size={12} />
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

function Faq({ kicker, title, items }: { kicker: string; title: string; items: LxFaq[] }) {
  const [open, setOpen] = React.useState(0)
  const base = React.useId()
  return (
    <section className="lx-section" data-lx-sec="faq">
      <Head kicker={kicker} title={title} />
      <div className="lx-faq lx-rv">
        {items.map((f, i) => {
          const on = open === i
          return (
            <div key={f.question} className="lx-faq-item" data-on={on}>
              <h3>
                <button type="button" id={base + "q" + i} aria-expanded={on} aria-controls={base + "a" + i} onClick={() => setOpen(on ? -1 : i)}>
                  <span>{f.question}</span>
                  <i aria-hidden="true" />
                </button>
              </h3>
              <div id={base + "a" + i} role="region" aria-labelledby={base + "q" + i} className="lx-faq-a">
                <div>
                  <p>{f.answer}</p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function CtaBand({ cta, go }: { cta: NonNullable<LongExposureAgencyTemplateProps["cta"]>; go: Go }) {
  return (
    <section className="lx-cta-wrap" data-lx-sec="contact">
      <FieldCanvas field={cta.field ?? "noir"} salt="cta" live track className="lx-cta lx-rv">
        <div className="lx-cta-in">
          <h2 className="lx-serif">
            <Lines text={cta.title ?? ""} />
          </h2>
          {cta.subtitle ? <p>{cta.subtitle}</p> : null}
          {cta.action ? (
            <a href={cta.action.href} className="lx-btn lx-btn-light" onClick={(e) => go(cta.action?.href, e)}>
              {cta.action.label}
            </a>
          ) : null}
          {cta.note ? <small>{cta.note}</small> : null}
        </div>
      </FieldCanvas>
    </section>
  )
}

function Footer({ brand, footer, go, theme, setTheme, showSwitch }: { brand: string; footer: NonNullable<LongExposureAgencyTemplateProps["footer"]>; go: Go; theme: Theme; setTheme: (t: Theme) => void; showSwitch: boolean }) {
  return (
    <footer className="lx-footer">
      <div className="lx-foot-top">
        <div className="lx-foot-brand">
          <Brand name={brand} go={go} />
          <p>
            <Lines text={footer.tagline ?? ""} />
          </p>
          <div className="lx-socials">
            {(footer.socials ?? []).map((s) => (
              <a key={s.kind} href={s.href ?? "#"} aria-label={s.kind} onClick={(e) => go(s.href, e)}>
                <Social kind={s.kind} />
              </a>
            ))}
          </div>
        </div>
        {(footer.columns ?? []).map((col) => (
          <nav key={col.title} className="lx-foot-col" aria-label={col.title}>
            <p className="lx-serif">{col.title}</p>
            {col.links.map((l) => (
              <NavLink key={l.label} link={l} go={go} />
            ))}
          </nav>
        ))}
      </div>
      <div className="lx-foot-bottom">
        <span>{footer.copyright}</span>
        {showSwitch ? <button type="button" className="lx-theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={"Switch to " + (theme === "dark" ? "light" : "dark") + " theme"}>
          <i data-on={theme === "light"}>Light</i>
          <i data-on={theme === "dark"}>Dark</i>
        </button> : null}
        {footer.credit ? (
          <span className="lx-credit">
            {footer.credit.label}
            <a href={footer.credit.href ?? "#"} onClick={(e) => go(footer.credit?.href, e)}>
              <Avatar name={footer.credit.name} size={22} />
              {footer.credit.name}
            </a>
          </span>
        ) : null}
      </div>
    </footer>
  )
}

function CasesPage({ title, subtitle, cases, pageSize, go, primary, secondary }: { title: string; subtitle: string; cases: LxCase[]; pageSize: number; go: Go; primary?: LxLink; secondary?: LxLink }) {
  const [shown, setShown] = React.useState(pageSize)
  const [filter, setFilter] = React.useState("All")
  const industries = ["All", ...Array.from(new Set(cases.map((c) => c.industry)))]
  const list = filter === "All" ? cases : cases.filter((c) => c.industry === filter)
  const visible = list.slice(0, shown)
  return (
    <>
      <section className="lx-hero lx-hero-cases">
        <h1 className="lx-h1 lx-serif lx-in">
          <Lines text={title} />
        </h1>
        <p className="lx-lede lx-in" style={{ animationDelay: "80ms" }}>
          {subtitle}
        </p>
        <div className="lx-actions lx-in" style={{ animationDelay: "140ms" }}>
          {primary ? (
            <a href={primary.href} className="lx-btn" onClick={(e) => go(primary.href, e)}>
              {primary.label}
            </a>
          ) : null}
          {secondary ? (
            <a href={secondary.href} className="lx-btn lx-btn-soft" onClick={(e) => go(secondary.href, e)}>
              {secondary.label}
            </a>
          ) : null}
        </div>
      </section>
      {industries.length > 2 ? (
        <div className="lx-filters lx-in" style={{ animationDelay: "180ms" }} role="group" aria-label="Filter by kind">
          {industries.map((ind) => (
            <button
              key={ind}
              type="button"
              aria-pressed={filter === ind}
              data-on={filter === ind}
              onClick={() => {
                setFilter(ind)
                setShown(pageSize)
              }}
            >
              {ind}
            </button>
          ))}
        </div>
      ) : null}
      <div className="lx-cases">
        {visible.map((c, i) => (
          <CaseCard key={c.id} c={c} go={go} index={i} />
        ))}
      </div>
      <div className="lx-more">
        {shown < list.length ? (
          <button type="button" className="lx-btn" onClick={() => setShown((n) => n + pageSize)}>
            Load more
          </button>
        ) : list.length > pageSize ? (
          <span className="lx-more-end">That's every result file we link to.</span>
        ) : null}
      </div>
    </>
  )
}

function CaseDetail({ c, next, go }: { c: LxCase; next: LxCase; go: Go }) {
  const sections = c.sections ?? []
  return (
    <article className="lx-detail">
      <FieldCanvas field={c.field} salt={c.id} live track className="lx-banner lx-in">
        <button type="button" className="lx-chip-btn lx-banner-back" aria-label="Back to all evidence" onClick={() => go("#cases")}>
          <Arrow dir="left" size={14} />
        </button>
        <span className="lx-case-tag lx-banner-tag">{c.industry}</span>
        <div className="lx-banner-copy">
          <h1 className="lx-serif">{c.name}</h1>
          <p>{c.tagline}</p>
        </div>
        <button type="button" className="lx-chip-btn lx-chip-dark lx-banner-next" aria-label={"Next study: " + next.name} onClick={() => go("#case:" + next.id)}>
          <Arrow size={14} />
        </button>
      </FieldCanvas>
      <div className="lx-prose">
        {sections.map((s) => (
          <section key={s.label} className="lx-prose-sec lx-rv">
            <Pill>{s.label}</Pill>
            <p className="lx-prose-lead lx-serif">{s.lead}</p>
            {s.body ? <p className="lx-prose-body">{s.body}</p> : null}
          </section>
        ))}
        {c.results && c.results.length ? (
          <section className="lx-prose-sec lx-rv">
            <Pill>Results</Pill>
            <Stats stats={c.results} className="lx-stats-3" />
          </section>
        ) : null}
        {c.stack && c.stack.length ? (
          <section className="lx-prose-sec lx-rv">
            <Pill>Sources</Pill>
            <div className="lx-stack">
              {c.stack.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </div>
          </section>
        ) : null}
      </div>
      {next.id !== c.id ? (
        <a href={"#case:" + next.id} className="lx-next lx-rv" onClick={(e) => go("#case:" + next.id, e)}>
          <span className="lx-next-copy">
            <small>Next study</small>
            <b className="lx-serif">{next.name}</b>
            <span>{next.summary}</span>
          </span>
          <FieldCanvas field={next.field} salt={next.id} className="lx-next-img">
            <span className="lx-case-logo">
              <ClientLockup name={next.name} mark={next.mark} serif={next.serif} size={20} />
            </span>
          </FieldCanvas>
        </a>
      ) : null}
    </article>
  )
}

function NotFound({ go }: { go: Go }) {
  return (
    <section className="lx-404">
      <FieldCanvas field="glacier" salt="404" live track className="lx-404-img lx-in">
        <span className="lx-serif">404</span>
      </FieldCanvas>
      <h1 className="lx-h2 lx-serif lx-in">Cache miss.</h1>
      <p className="lx-lede lx-in">Nothing is stored under that address. Everything else is still here.</p>
      <div className="lx-actions lx-in">
        <a href="#home" className="lx-btn" onClick={(e) => go("#home", e)}>
          Back home
        </a>
        <a href="#cases" className="lx-btn lx-btn-soft" onClick={(e) => go("#cases", e)}>
          See the evidence
        </a>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ main */

export default function LongExposureAgencyTemplate({
  brand = "Brand",
  nav = DEFAULT_NAV,
  navCta = { label: "Get started" },
  hero: heroIn,
  clientsTitle = "",
  clients = DEFAULT_CLIENTS,
  stats = DEFAULT_STATS,
  services: servicesIn,
  process: processIn,
  cases = DEFAULT_CASES,
  casesPage,
  insights: insightsIn,
  faq: faqIn,
  cta: ctaIn,
  footer: footerIn,
  work,
  demo,
  themeSwitch = true,
  initialPage = "home",
  serif = SERIF,
  sans = SANS,
  ink,
  defaultTheme = "system",
  maxWidth = "1120px",
  height = "100svh",
  className,
}: LongExposureAgencyTemplateProps) {
  const rootRef = React.useRef(null as HTMLDivElement | null)
  const reduced = useReducedMotion()
  const caseIds = cases.map((c) => c.id)
  const [page, setPage] = React.useState(
    (): Page =>
      typeof initialPage === "object"
        ? caseIds.includes(initialPage.case)
          ? { name: "case", id: initialPage.case }
          : { name: "404" }
        : initialPage === "cases"
          ? { name: "cases" }
          : { name: "home" },
  )
  const [pending, setPending] = React.useState(null as { section?: string; top: boolean } | null)
  const [menu, setMenu] = React.useState(false)
  const [theme, setThemeState] = React.useState((defaultTheme === "dark" ? "dark" : "light") as Theme)
  const [themeTouched, setThemeTouched] = React.useState(false)

  const hero = { ...heroIn }
  const services = { kicker: "", title: "", items: DEFAULT_SERVICES, ...servicesIn }
  const process = { kicker: "", title: "", steps: DEFAULT_STEPS, ...processIn }
  const insights = { kicker: "", title: "", items: DEFAULT_INSIGHTS, ...insightsIn }
  const faq = { kicker: "FAQ", title: "", items: DEFAULT_FAQ, ...faqIn }
  const cta = { title: "", ...ctaIn }
  const footer = { columns: [] as LxColumn[], ...footerIn }
  const pageSize = Math.max(1, casesPage?.pageSize ?? 4)

  // system theme follows the host's .dark class, then the OS
  React.useEffect(() => {
    if (defaultTheme !== "system" || themeTouched) return
    const html = document.documentElement
    const mq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null
    const read = () => setThemeState(html.classList.contains("dark") || (!html.classList.contains("light") && !!mq?.matches) ? "dark" : "light")
    read()
    const mo = new MutationObserver(read)
    mo.observe(html, { attributes: true, attributeFilter: ["class"] })
    mq?.addEventListener?.("change", read)
    return () => {
      mo.disconnect()
      mq?.removeEventListener?.("change", read)
    }
  }, [defaultTheme, themeTouched])
  const setTheme = (t: Theme) => {
    setThemeTouched(true)
    setThemeState(t)
  }

  // Sunborn: the nav is see-through while it sits over the full-screen hero.
  const navRef = React.useRef(null as HTMLElement | null)
  const [over, setOver] = React.useState(page.name === "home")
  React.useEffect(() => {
    const nav = navRef.current
    const root = rootRef.current
    if (!nav || !root) return
    const update = () => {
      root.style.setProperty("--lx-nav-h", nav.offsetHeight + "px")
      const hero = root.querySelector(".lx-hero-full") as HTMLElement | null
      setOver(!!hero && hero.getBoundingClientRect().top + hero.offsetHeight * 0.62 > nav.offsetHeight)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [page])

  const go: Go = (href, e) => {
    const t = parseTarget(href, caseIds)
    if (t.kind === "external") return
    e?.preventDefault()
    setMenu(false)
    if (t.kind === "none") return
    const same = JSON.stringify(t.page) === JSON.stringify(page)
    const apply = () => {
      if (!same) setPage(t.page)
      setPending({ section: t.section, top: !t.section })
    }
    // A new page grows out of the click; a jump within the page just scrolls.
    if (same) apply()
    else reveal(apply, e)
  }

  // after a page switch or an in-page link: land on the section, or the top
  React.useLayoutEffect(() => {
    if (!pending) return
    const root = rootRef.current
    setPending(null)
    if (!root) return
    const target = pending.section ? (root.querySelector('[data-lx-sec="' + pending.section + '"]') as HTMLElement | null) : null
    if (target) {
      const y = target.getBoundingClientRect().top + window.scrollY - 76
      window.scrollTo({ top: y, behavior: reduced ? "auto" : "smooth" })
    } else if (root.getBoundingClientRect().top < 0) {
      window.scrollTo({ top: root.getBoundingClientRect().top + window.scrollY, behavior: "auto" })
    }
  }, [pending, reduced])

  // a link from another page (/#process, /#case:<id>) lands on its target
  const goRef = React.useRef(go)
  goRef.current = go
  React.useEffect(() => {
    const follow = () => {
      const h = decodeURIComponent(window.location.hash)
      if (h && h !== "#") goRef.current(h)
    }
    follow()
    window.addEventListener("hashchange", follow)
    return () => window.removeEventListener("hashchange", follow)
  }, [])

  // things below the fold rise in as they arrive; things on screen never hide
  const pageKey = page.name === "case" ? "case:" + page.id : page.name
  React.useEffect(() => {
    const root = rootRef.current
    if (!root || reduced || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          ;(e.target as HTMLElement).dataset.rv = "1"
          io.unobserve(e.target)
        }
      },
      { rootMargin: "0px 0px -6% 0px" },
    )
    const els = root.querySelectorAll(".lx-rv")
    els.forEach((el) => {
      const h = el as HTMLElement
      // a hidden one from an earlier run (StrictMode runs effects twice) is observed again
      if (h.dataset.rv === "1") return
      if (!h.dataset.rv && h.getBoundingClientRect().top < window.innerHeight) return
      h.dataset.rv = "0"
      io.observe(h)
    })
    return () => io.disconnect()
  }, [pageKey, reduced])

  // the mobile menu closes on Escape or a click outside the nav
  React.useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false)
    const onDown = (e: PointerEvent) => {
      const navEl = rootRef.current?.querySelector(".lx-nav")
      if (navEl && !navEl.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onDown)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onDown)
    }
  }, [menu])

  const current = cases.find((c) => page.name === "case" && c.id === page.id)
  const next = current ? cases[nextIndex(cases.indexOf(current), 1, cases.length)] : undefined
  const navCurrent = (l: LxLink) => {
    const t = parseTarget(l.href, caseIds)
    return t.kind === "page" && !t.section && (t.page.name === page.name || (t.page.name === "cases" && page.name === "case"))
  }

  const vars = {
    minHeight: height,
    "--lx-max": maxWidth,
    "--lx-serif": serif,
    "--lx-sans": sans,
    ...(ink && theme === "light" ? { "--lx-btn": ink, "--lx-ink": ink } : {}),
  } as React.CSSProperties

  return (
    <div ref={rootRef} className={"lx-root" + (className ? " " + className : "")} data-theme={theme} style={vars}>
      <style>{LX_CSS}</style>
      <div className="lx-frame">
        <header ref={navRef} className="lx-nav" data-open={menu} data-over={over && !menu}>
          <Brand name={brand} go={go} />
          <nav className="lx-links" aria-label="Main">
            {nav.map((l) => (
              <NavLink key={l.label} link={l} go={go} current={navCurrent(l)} />
            ))}
          </nav>
          <div className="lx-nav-end">
            <a href={navCta.href} className="lx-btn lx-btn-sm" onClick={(e) => go(navCta.href, e)}>
              {navCta.label}
            </a>
            <button type="button" className="lx-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <i />
              <i />
            </button>
          </div>
          <nav className="lx-drawer" aria-label="Mobile">
            {nav.map((l) => (
              <NavLink key={l.label} link={l} go={go} current={navCurrent(l)} />
            ))}
            <a href={navCta.href} className="lx-btn" onClick={(e) => go(navCta.href, e)}>
              {navCta.label}
            </a>
          </nav>
        </header>

        <main className="lx-main" key={pageKey}>
          {page.name === "home" ? (
            <>
              <Hero hero={hero} word={hero.word ?? brand} go={go} />
              {clients.length ? <Marquee title={clientsTitle} clients={clients} /> : null}
              {stats.length ? (
                <section className="lx-section lx-section-tight" data-lx-sec="about">
                  <Stats stats={stats} />
                </section>
              ) : null}
              {demo ? (
                <section className="lx-section" data-lx-sec="demo">
                  {demo}
                </section>
              ) : null}
              {services.items.length ? <Services kicker={services.kicker} title={services.title} items={services.items} /> : null}
              {process.steps.length ? <Process kicker={process.kicker} title={process.title} steps={process.steps} go={go} scale={process.scale} link={process.link} /> : null}
              {cases.length ? (
                <section className="lx-section" data-lx-sec="work">
                  <Head kicker={work?.kicker ?? "Selected work"} title={work?.title ?? "Selected work."} />
                  <div className="lx-cases">
                    {cases.slice(0, 2).map((c, i) => (
                      <CaseCard key={c.id} c={c} go={go} index={i} />
                    ))}
                  </div>
                  <div className="lx-more">
                    <a href="#cases" className="lx-btn lx-btn-soft" onClick={(e) => go("#cases", e)}>
                      {work?.more ?? "All"} <Arrow size={12} />
                    </a>
                  </div>
                </section>
              ) : null}
              {insights.items.length ? <Insights kicker={insights.kicker} title={insights.title} items={insights.items} go={go} /> : null}
              {faq.items.length ? <Faq kicker={faq.kicker} title={faq.title} items={faq.items} /> : null}
            </>
          ) : page.name === "cases" ? (
            <CasesPage
              title={casesPage?.title ?? ""}
              subtitle={casesPage?.subtitle ?? ""}
              cases={cases}
              pageSize={pageSize}
              go={go}
              primary={hero.primary}
              secondary={hero.secondary}
            />
          ) : page.name === "case" && current && next ? (
            <CaseDetail c={current} next={next} go={go} />
          ) : (
            <NotFound go={go} />
          )}
          {page.name !== "404" ? <CtaBand cta={cta} go={go} /> : null}
        </main>

        <Footer brand={brand} footer={footer} go={go} theme={theme} setTheme={setTheme} showSwitch={themeSwitch} />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ styles */

const LX_CSS = `
.lx-root{--lx-card:#f8fafa;--lx-soft:#eff3f3;--lx-soft2:#e6ecec;--lx-ink:#111618;--lx-ink2:#2a3235;--lx-muted:#5e686c;--lx-faint:#8e979b;--lx-line:rgba(17,22,24,.08);--lx-btn:#121719;--lx-btn-ink:#ffffff;--lx-glass:rgba(24,27,30,.42);--lx-shadow:0 1px 2px rgba(17,22,24,.05),0 8px 24px -12px rgba(17,22,24,.12);position:relative;isolation:isolate;box-sizing:border-box;width:100%;background:var(--lx-card);color:var(--lx-ink);font-family:var(--lx-sans);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;overflow-x:clip;transition:background-color .4s ease,color .4s ease}
.lx-root[data-theme=dark]{--lx-card:#0f1213;--lx-soft:#161a1c;--lx-soft2:#1d2225;--lx-ink:#edf1f2;--lx-ink2:#cdd4d6;--lx-muted:#98a2a6;--lx-faint:#6b7579;--lx-line:rgba(255,255,255,.08);--lx-btn:#eef2f3;--lx-btn-ink:#0e1214;--lx-glass:rgba(10,12,14,.5);--lx-shadow:0 1px 2px rgba(0,0,0,.3),0 10px 30px -12px rgba(0,0,0,.6)}
:where(.lx-root) :where(*,*::before,*::after){box-sizing:border-box}
:where(.lx-root) :where(h1,h2,h3,p,ul,figure,blockquote){margin:0;padding:0}
:where(.lx-root) :where(ul){list-style:none}
:where(.lx-root) :where(a){color:inherit;text-decoration:none}
:where(.lx-root) :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer}
:where(.lx-root) :where(input,textarea){font:inherit;color:inherit}
:where(.lx-root) :where(svg,canvas){display:block;max-width:none}
:where(.lx-root) :where(a,button,input,textarea):focus-visible{outline:2px solid var(--lx-ink);outline-offset:2px}
.lx-serif{font-family:var(--lx-serif);font-weight:400}
.lx-frame{position:relative;width:100%;container-type:inline-size;container-name:lx;overflow:clip}
.lx-main{display:block;padding:0 max(clamp(16px,6.5cqw,96px),calc((100cqw - var(--lx-max)) / 2))}

/* ---------- nav ---------- */
.lx-nav{position:sticky;top:0;z-index:20;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px;padding:22px max(clamp(16px,6.5cqw,96px),calc((100cqw - var(--lx-max)) / 2));background:color-mix(in oklab,var(--lx-card) 82%,transparent);backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2)}
.lx-brand{display:inline-flex;align-items:center;gap:8px;justify-self:start;font-size:24px;line-height:1;letter-spacing:-.02em}
.lx-brand .lx-dots{transition:transform .5s cubic-bezier(.2,.8,.2,1)}
.lx-brand:hover .lx-dots{transform:rotate(45deg)}
.lx-dots{fill:currentColor;flex:none}
.lx-dots circle{transition:transform .35s cubic-bezier(.2,.8,.2,1);transform-origin:8px 8px}
.lx-links{display:flex;gap:30px;font-size:14px;color:var(--lx-ink2)}
.lx-links a{position:relative;padding:4px 0;transition:color .2s}
.lx-links a::after{content:"";position:absolute;left:0;right:0;bottom:-2px;height:1px;background:currentColor;transform:scaleX(0);transform-origin:left;transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.lx-links a:hover::after,.lx-links a[aria-current=page]::after{transform:scaleX(1)}
.lx-links a[aria-current=page]{color:var(--lx-ink)}
.lx-nav-end{justify-self:end;display:flex;align-items:center;gap:10px}
.lx-burger{display:none;width:40px;height:40px;border-radius:10px;background:var(--lx-soft2);position:relative}
.lx-burger i{position:absolute;left:12px;right:12px;height:1.5px;background:var(--lx-ink);border-radius:2px;transition:transform .3s ease,top .3s ease}
.lx-burger i:first-child{top:16px}
.lx-burger i:last-child{top:23px}
.lx-nav[data-open=true] .lx-burger i:first-child{top:19.5px;transform:rotate(45deg)}
.lx-nav[data-open=true] .lx-burger i:last-child{top:19.5px;transform:rotate(-45deg)}
.lx-nav .lx-drawer{display:none}

/* ---------- buttons, pills ---------- */
.lx-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 24px;border-radius:12px;background:var(--lx-btn);color:var(--lx-btn-ink);font-size:14px;font-weight:500;letter-spacing:-.005em;white-space:nowrap;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 1px 2px rgba(0,0,0,.12);transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .2s,background-color .3s}
.lx-btn:hover{transform:translateY(-1px)}
.lx-btn:active{transform:translateY(0) scale(.98)}
.lx-btn[disabled]{opacity:.6;cursor:progress}
.lx-btn-sm{height:38px;padding:0 18px;font-size:13px;border-radius:10px}
.lx-btn-soft{background:var(--lx-soft2);color:var(--lx-ink);box-shadow:none}
.lx-btn-soft:hover{background:color-mix(in oklab,var(--lx-soft2) 80%,var(--lx-ink) 8%)}
.lx-btn-light{background:#eef1f2;color:#111618;box-shadow:0 6px 24px -8px rgba(0,0,0,.5)}
.lx-pill{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:8px;background:var(--lx-soft2);color:var(--lx-ink2);font-size:12px;letter-spacing:.005em}
.lx-pill-dark{background:#121719;color:#fff}
.lx-link{display:inline-flex;align-items:center;gap:6px;font-size:14px;border-bottom:1px solid var(--lx-line);padding-bottom:2px;transition:gap .25s,border-color .25s}
.lx-link:hover{gap:10px;border-color:var(--lx-ink)}
.lx-glass{position:absolute;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--lx-glass);color:#fff;backdrop-filter:blur(16px) saturate(1.3);-webkit-backdrop-filter:blur(16px) saturate(1.3);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.lx-glass .lx-dots{fill:#fff}
.lx-glass b{display:block;font-size:13px;font-weight:500}
.lx-glass small{display:block;font-size:11px;opacity:.65}

/* ---------- hero ---------- */
.lx-hero{display:flex;flex-direction:column;align-items:center;text-align:center;padding-top:clamp(28px,4.5cqw,64px)}
.lx-h1{font-size:clamp(38px,5.4cqw,74px);line-height:1.04;letter-spacing:-.035em;max-width:24ch;text-wrap:balance}
.lx-lede{margin-top:20px;max-width:46ch;color:var(--lx-muted);font-size:clamp(15px,1.35cqw,17px);line-height:1.6}
.lx-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:28px}
.lx-field{position:relative;overflow:hidden;isolation:isolate}
.lx-field>canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
.lx-hero-vis{width:100%;margin-top:clamp(28px,4.5cqw,56px);aspect-ratio:2.09/1;min-height:300px;border-radius:clamp(18px,2.6cqw,32px);color:#fff;cursor:crosshair;touch-action:pan-y}
.lx-hero-word{position:absolute;left:50%;top:50%;transform:translate(-50%,-52%);font-size:clamp(64px,13cqw,180px);font-style:italic;font-weight:300;line-height:1.1;padding:0 .1em;letter-spacing:-.045em;color:transparent;background:linear-gradient(180deg,rgba(255,255,255,.98) 10%,rgba(255,255,255,.55) 55%,rgba(255,255,255,.05) 92%);-webkit-background-clip:text;background-clip:text;pointer-events:none;mix-blend-mode:screen;white-space:nowrap;filter:drop-shadow(0 0 18px rgba(255,255,255,.28))}
.lx-hero-word::before,.lx-hero-word::after{content:attr(data-word);position:absolute;inset:0;padding:inherit;color:transparent;background:inherit;-webkit-background-clip:text;background-clip:text;pointer-events:none}
.lx-hero-word::before{filter:blur(14px);opacity:.75;transform:scaleX(1.06);animation:lx-trail 7s ease-in-out infinite alternate}
.lx-hero-word::after{filter:blur(3px);opacity:.35;transform:translateX(.06em);animation:lx-trail 9s ease-in-out infinite alternate-reverse}
@keyframes lx-trail{from{transform:translateX(-.05em) scaleX(1.02)}to{transform:translateX(.08em) scaleX(1.1)}}
/* Sunborn: full-screen hero under a see-through nav */
.lx-hero-full{position:relative;display:block;padding:0;width:100cqw;margin:calc(-1 * var(--lx-nav-h,86px)) 0 0 calc(50% - 50cqw)}
.lx-hero-full .lx-hero-vis{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100svh;min-height:600px;aspect-ratio:auto;margin:0;padding:calc(var(--lx-nav-h,86px) + 24px) clamp(16px,6.5cqw,96px) 18vh;border-radius:0}
.lx-hero-full .lx-hero-vis::after{content:"";position:absolute;left:0;right:0;bottom:0;height:34%;z-index:-1;pointer-events:none;background:linear-gradient(180deg,transparent,color-mix(in oklab,var(--lx-card) 55%,transparent) 62%,var(--lx-card))}
.lx-hero-full .lx-hero-vis::before{content:"";position:absolute;inset:0 0 auto;height:30%;z-index:-1;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,.35),transparent)}
.lx-hero-copy{position:relative;display:flex;flex-direction:column;align-items:center;max-width:900px}
.lx-hero-copy::before{content:"";position:absolute;inset:-12% -18%;z-index:-1;pointer-events:none;background:radial-gradient(closest-side,rgba(0,0,0,.32),transparent)}
.lx-hero-full .lx-h1{color:#fff;text-shadow:0 2px 40px rgba(0,0,0,.35)}
.lx-hero-full .lx-lede{color:rgba(255,255,255,.8);text-shadow:0 1px 20px rgba(0,0,0,.4)}
.lx-hero-full .lx-btn{background:#fff;color:#111618}
.lx-hero-full .lx-btn-soft{background:rgba(255,255,255,.14);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28),inset 0 1px 0 rgba(255,255,255,.35);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4)}
.lx-hero-full .lx-hero-badge{position:relative;left:auto;top:auto;margin-bottom:clamp(18px,2.4cqw,28px);text-align:left}
.lx-hero-full .lx-hero-word{top:auto;bottom:5%;transform:translateX(-50%);font-size:clamp(110px,22cqw,360px);opacity:.34;z-index:-1}
.lx-hero-full .lx-hero-trust{position:absolute;left:0;right:0;bottom:clamp(18px,4vh,40px);text-align:center;font-size:12px;letter-spacing:.02em;color:var(--lx-muted);white-space:nowrap}
.lx-hero-full .lx-hero-hint{top:calc(var(--lx-nav-h,86px) + 12px);bottom:auto}
.lx-nav{transition:background-color .4s ease,color .4s ease,backdrop-filter .4s ease}
.lx-nav[data-over=true]{background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none;color:#fff}
.lx-nav[data-over=true] .lx-links{color:rgba(255,255,255,.78)}
.lx-nav[data-over=true] .lx-links a[aria-current=page],.lx-nav[data-over=true] .lx-links a:hover{color:#fff}
.lx-nav[data-over=true] .lx-nav-end .lx-btn{background:rgba(255,255,255,.14);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.lx-nav[data-over=true] .lx-burger{background:rgba(255,255,255,.16)}
.lx-nav[data-over=true] .lx-burger i{background:#fff}
.lx-hero-badge{left:clamp(10px,1.6cqw,20px);top:clamp(10px,1.6cqw,20px);text-align:left}
.lx-hero-trust{right:clamp(10px,1.6cqw,20px);bottom:clamp(10px,1.6cqw,20px);text-align:left}
.lx-faces{display:flex}
.lx-faces svg{border-radius:50%;box-shadow:0 0 0 2px rgba(30,32,34,.9)}
.lx-faces svg+svg{margin-left:-8px}
.lx-hero-hint{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.45);opacity:0;transition:opacity .4s}
.lx-hero-vis:hover .lx-hero-hint{opacity:1}

/* ---------- clients ---------- */
.lx-clients{padding-top:clamp(56px,7cqw,96px);text-align:center}
.lx-clients-title{color:var(--lx-muted);font-size:15px}
.lx-marquee{margin-top:30px;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 14%,#000 86%,transparent);mask-image:linear-gradient(90deg,transparent,#000 14%,#000 86%,transparent)}
.lx-marquee-track{display:flex;width:max-content;animation:lx-marq 38s linear infinite}
.lx-marquee:hover .lx-marquee-track{animation-play-state:paused}
.lx-marquee-set{display:flex;align-items:center;gap:clamp(36px,5cqw,64px);padding-right:clamp(36px,5cqw,64px)}
.lx-tag{display:inline-flex;align-items:center;gap:9px;white-space:nowrap;font-family:var(--lx-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:13px;letter-spacing:.02em;color:var(--lx-ink2);opacity:.85}
.lx-lockup{display:inline-flex;align-items:center;gap:.36em;font-weight:700;letter-spacing:-.03em;line-height:1;white-space:nowrap}
.lx-lockup-serif{font-family:var(--lx-serif);font-weight:400;letter-spacing:-.02em}
.lx-marquee .lx-lockup{color:var(--lx-ink2);opacity:.82;transition:opacity .3s}
.lx-marquee .lx-lockup:hover{opacity:1}
@keyframes lx-marq{to{transform:translateX(-50%)}}

/* ---------- stats ---------- */
.lx-section{padding-top:clamp(72px,10cqw,140px)}
.lx-section-tight{padding-top:clamp(48px,6cqw,88px)}
.lx-stats{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
.lx-stat{background:var(--lx-soft);border-radius:18px;padding:clamp(28px,4cqw,48px) 24px;text-align:center;transition:background-color .3s}
.lx-stat:hover{background:var(--lx-soft2)}
.lx-num{display:block;font-family:var(--lx-serif);font-size:clamp(38px,4.6cqw,58px);line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.lx-stat p{margin-top:12px;color:var(--lx-muted);font-size:14px}
.lx-stats-3{grid-template-columns:repeat(3,1fr);margin-top:18px}
.lx-stats-3 .lx-stat{padding:24px 14px}
.lx-stats-3 .lx-num{font-size:clamp(28px,3.4cqw,40px)}
.lx-stats-3 .lx-stat p{font-size:12.5px}

/* ---------- section heads ---------- */
.lx-head{display:flex;flex-direction:column;align-items:center;text-align:center;margin-bottom:clamp(32px,4.5cqw,56px)}
.lx-head-left{align-items:flex-start;text-align:left}
.lx-h2{margin-top:18px;font-size:clamp(34px,4.6cqw,60px);line-height:1.04;letter-spacing:-.03em}
.lx-head .lx-lede{margin-top:16px}

/* ---------- services ---------- */
.lx-svc{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:6px}
.lx-svc-tabs{display:flex;flex-direction:column;gap:6px}
.lx-svc-tab{display:grid;grid-template-columns:auto 1fr auto;align-items:start;gap:16px;width:100%;padding:20px 22px;border-radius:18px;background:var(--lx-soft);text-align:left;transition:background-color .3s,color .3s}
.lx-svc-tab:hover{background:var(--lx-soft2)}
.lx-svc-tab[aria-selected=true]{background:var(--lx-btn);color:var(--lx-btn-ink)}
.lx-svc-n{font-size:12px;opacity:.55;padding-top:3px;font-variant-numeric:tabular-nums}
.lx-svc-t b{display:block;font-family:var(--lx-serif);font-weight:400;font-size:22px;letter-spacing:-.02em;line-height:1.2}
.lx-svc-t small{display:grid;grid-template-rows:0fr;opacity:0;font-size:13.5px;line-height:1.55;transition:grid-template-rows .45s cubic-bezier(.2,.8,.2,1),opacity .3s,margin .45s;overflow:hidden}
.lx-svc-t small>span{min-height:0;overflow:hidden}
.lx-svc-tab[aria-selected=true] .lx-svc-t small{grid-template-rows:1fr;opacity:.72;margin-top:8px}
.lx-svc-tab>svg{margin-top:6px;opacity:.4;transition:transform .3s,opacity .3s}
.lx-svc-tab[aria-selected=true]>svg{opacity:1;transform:rotate(-45deg)}
.lx-svc-panel{display:flex;flex-direction:column;gap:6px;min-width:0}
.lx-svc-img{flex:1;min-height:300px;border-radius:18px;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px}
.lx-svc-metric{left:16px;bottom:16px;font-size:13px}
.lx-svc-points{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.lx-svc-points li{display:flex;gap:10px;align-items:flex-start;padding:16px;border-radius:14px;background:var(--lx-soft);font-size:13px;line-height:1.45;color:var(--lx-ink2);animation:lx-up .6s cubic-bezier(.2,.8,.2,1) both}
.lx-svc-points .lx-dots{margin-top:3px;opacity:.6}
.lx-flow{display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:0;row-gap:10px}
.lx-node{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 13px;border-radius:10px;background:rgba(14,16,18,.42);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);font-size:12.5px;white-space:nowrap;animation:lx-pop .55s cubic-bezier(.2,.8,.2,1) both}
.lx-node i{width:6px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 10px #fff}
.lx-wire{position:relative;width:clamp(16px,3cqw,40px);height:1px;background:rgba(255,255,255,.4);overflow:visible}
.lx-wire b{position:absolute;top:-2px;left:0;width:5px;height:5px;border-radius:50%;background:#fff;box-shadow:0 0 8px #fff;animation:lx-run 1.8s linear infinite;animation-delay:inherit}
@keyframes lx-run{0%{left:0;opacity:0}15%{opacity:1}85%{opacity:1}100%{left:100%;opacity:0}}
@keyframes lx-pop{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}

/* ---------- process ---------- */
.lx-proc{display:flex;flex-direction:column;gap:6px}
.lx-steps{display:grid;grid-template-columns:repeat(var(--lx-n,4),minmax(0,1fr));gap:6px}
.lx-step{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:18px 18px 16px;border-radius:16px;background:var(--lx-soft);text-align:left;transition:background-color .3s}
.lx-step:hover{background:var(--lx-soft2)}
.lx-step[data-on=true]{background:var(--lx-soft2)}
.lx-step-days{font-size:12px;color:var(--lx-muted)}
.lx-step b{font-size:20px;letter-spacing:-.02em;line-height:1.2}
.lx-step-bar{position:relative;display:block;width:100%;height:2px;margin-top:10px;border-radius:2px;background:var(--lx-line);overflow:hidden}
.lx-step-bar i{position:absolute;inset:0;background:var(--lx-ink);transform:scaleX(0);transform-origin:left}
.lx-step[data-on=true] .lx-step-bar i{transform:scaleX(1)}
.lx-step-bar i[data-run=true]{animation:lx-fill 4.8s linear both}
@keyframes lx-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.lx-proc-panel{display:grid;grid-template-columns:1.1fr 1fr;gap:clamp(20px,3cqw,48px);padding:clamp(16px,2.4cqw,28px);min-height:420px;border-radius:18px;color:#fff;animation:lx-fade .5s ease both}
.lx-proc-panel::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,rgba(8,10,14,.2),rgba(8,10,14,.06) 40%,rgba(8,10,14,.4))}
.lx-proc-n{display:block;font-size:clamp(44px,5cqw,72px);line-height:1;letter-spacing:-.04em;color:#fff;opacity:.5}
.lx-proc-lead{margin-top:12px;font-size:clamp(20px,2.2cqw,26px);line-height:1.32;letter-spacing:-.015em;color:#fff;text-shadow:0 1px 20px rgba(0,0,0,.2)}
.lx-proc-copy ul{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.lx-proc-copy li{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.26);font-size:13px;color:#fff}
.lx-proc-vis{display:flex;flex-direction:column;justify-content:space-between;gap:18px;padding:clamp(6px,1cqw,12px)}
.lx-proc-copy{align-self:stretch;padding:clamp(20px,2.6cqw,32px);border-radius:14px;background:linear-gradient(160deg,rgba(255,255,255,.16),rgba(12,16,22,.16));border:1px solid rgba(255,255,255,.24);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 30px 60px -40px rgba(0,0,0,.6)}
.lx-pv-top{display:flex;justify-content:space-between;font-size:12px;color:rgba(255,255,255,.78)}
.lx-pv-name{display:grid;gap:8px;margin-top:auto}
.lx-pv-name small{font-size:12px;letter-spacing:.02em;color:rgba(255,255,255,.75)}
.lx-pv-name b{font-weight:400;font-size:clamp(36px,4.6cqw,64px);line-height:1;letter-spacing:-.035em;text-shadow:0 2px 40px rgba(0,0,0,.3)}
.lx-tl{position:relative;height:44px;border-radius:14px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.26);-webkit-backdrop-filter:blur(14px) saturate(1.6);backdrop-filter:blur(14px) saturate(1.6);box-shadow:inset 0 1px 0 rgba(255,255,255,.45);cursor:ew-resize;touch-action:none;overflow:hidden}
.lx-tl-seg{position:absolute;top:6px;bottom:6px;min-width:12px;border-radius:9px;background:rgba(255,255,255,.12);transition:background-color .35s,box-shadow .35s;box-shadow:inset 0 0 0 2px transparent;margin:0 3px}
.lx-tl-seg[data-done=true]{background:rgba(255,255,255,.38)}
.lx-tl-seg[data-on=true]{background:#fff;box-shadow:0 0 22px rgba(255,255,255,.75);overflow:hidden}
.lx-tl-seg[data-on=true]::after{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(90deg,transparent,rgba(255,255,255,0) 30%,rgba(120,140,160,.35) 50%,transparent 70%);background-size:220% 100%;animation:lx-sweep 2.4s ease-in-out infinite}
@keyframes lx-sweep{from{background-position:120% 0}to{background-position:-120% 0}}
.lx-proc-vis .lx-link{align-self:flex-start;color:#fff;border-color:rgba(255,255,255,.45)}
.lx-step[data-on=true]{background:var(--lx-ink);color:#fff}
.lx-step[data-on=true] .lx-step-days{color:rgba(255,255,255,.6)}
.lx-step[data-on=true] .lx-step-bar{background:rgba(255,255,255,.22)}
.lx-step[data-on=true] .lx-step-bar i{background:#fff}

/* ---------- case cards ---------- */
.lx-cases{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.lx-case{display:flex;flex-direction:column;gap:5px;min-width:0;border-radius:18px;outline-offset:4px}
.lx-case-img{aspect-ratio:2.5/1;min-height:150px;border-radius:18px;display:flex;align-items:center;justify-content:center;color:#fff}
.lx-case-img>canvas{transition:transform 1.2s cubic-bezier(.2,.8,.2,1)}
.lx-case:hover .lx-case-img>canvas,.lx-case:focus-visible .lx-case-img>canvas{transform:scale(1.06)}
.lx-case-tag{position:absolute;top:12px;right:12px;display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:8px;background:rgba(14,16,18,.62);color:#fff;font-size:11.5px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.lx-case-logo{display:inline-flex;filter:drop-shadow(0 2px 12px rgba(0,0,0,.25));transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.lx-case:hover .lx-case-logo{transform:scale(1.04)}
.lx-case-text{display:flex;flex-direction:column;justify-content:space-between;gap:28px;min-height:150px;padding:22px 24px;border-radius:18px;background:var(--lx-soft);transition:background-color .3s}
.lx-case:hover .lx-case-text{background:var(--lx-soft2)}
.lx-case-sum{font-size:14px;line-height:1.6;color:var(--lx-ink2);max-width:46ch}
.lx-case-foot{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:var(--lx-ink2)}
.lx-case-foot>span{display:inline-flex;align-items:center;gap:6px}
.lx-case-foot>span svg{opacity:0;transform:translateX(-6px);transition:opacity .3s,transform .3s}
.lx-case:hover .lx-case-foot>span svg{opacity:1;transform:none}
.lx-case-foot .lx-dots{opacity:.55;transition:transform .6s cubic-bezier(.2,.8,.2,1),opacity .3s}
.lx-case:hover .lx-case-foot .lx-dots{transform:rotate(45deg);opacity:1}
.lx-case:hover .lx-dots circle:nth-child(1){transform:translateY(-1px)}
.lx-case:hover .lx-dots circle:nth-child(2){transform:translateX(1px)}
.lx-case:hover .lx-dots circle:nth-child(3){transform:translateY(1px)}
.lx-case:hover .lx-dots circle:nth-child(4){transform:translateX(-1px)}
.lx-more{display:flex;justify-content:center;margin-top:clamp(32px,4cqw,48px)}
.lx-more-end{font-size:13px;color:var(--lx-muted)}
.lx-filters{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:clamp(28px,4cqw,44px) 0 18px}
.lx-filters button{height:32px;padding:0 14px;border-radius:9px;font-size:13px;color:var(--lx-ink2);background:var(--lx-soft);transition:background-color .25s,color .25s}
.lx-filters button:hover{background:var(--lx-soft2)}
.lx-filters button[data-on=true]{background:var(--lx-btn);color:var(--lx-btn-ink)}
.lx-hero-cases+.lx-cases{margin-top:clamp(36px,5cqw,64px)}

/* ---------- insights ---------- */
.lx-ins{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.lx-ins-card{display:flex;flex-direction:column;gap:14px;padding:6px 6px 20px;border-radius:20px;background:var(--lx-soft);transition:background-color .3s}
.lx-ins-card:hover{background:var(--lx-soft2)}
.lx-ins-img{aspect-ratio:16/10;border-radius:15px}
.lx-ins-img>canvas{transition:transform 1.2s cubic-bezier(.2,.8,.2,1)}
.lx-ins-card:hover .lx-ins-img>canvas{transform:scale(1.06)}
.lx-ins-card b{padding:0 14px;font-size:20px;line-height:1.25;letter-spacing:-.015em}
.lx-ins-meta{display:flex;justify-content:space-between;align-items:center;padding:0 14px;margin-top:auto;font-size:12.5px;color:var(--lx-muted)}
.lx-ins-meta svg{transition:transform .3s}
.lx-ins-card:hover .lx-ins-meta svg{transform:translateX(3px)}

/* ---------- faq ---------- */
.lx-faq{display:flex;flex-direction:column;gap:6px;max-width:760px;margin:0 auto}
.lx-faq-item{border-radius:16px;background:var(--lx-soft);transition:background-color .3s}
.lx-faq-item[data-on=true]{background:var(--lx-soft2)}
.lx-faq-item h3{font:inherit}
.lx-faq-item button{display:flex;align-items:center;justify-content:space-between;gap:20px;width:100%;padding:20px 22px;text-align:left;font-size:16px;font-weight:500;letter-spacing:-.01em}
.lx-faq-item button i{position:relative;flex:none;width:28px;height:28px;border-radius:8px;background:var(--lx-card);transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.lx-faq-item button i::before,.lx-faq-item button i::after{content:"";position:absolute;left:9px;right:9px;top:13.25px;height:1.5px;background:var(--lx-ink);border-radius:2px}
.lx-faq-item button i::after{transform:rotate(90deg);transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.lx-faq-item[data-on=true] button i{transform:rotate(180deg)}
.lx-faq-item[data-on=true] button i::after{transform:rotate(0deg)}
.lx-faq-a{display:grid;grid-template-rows:0fr;transition:grid-template-rows .45s cubic-bezier(.2,.8,.2,1)}
.lx-faq-item[data-on=true] .lx-faq-a{grid-template-rows:1fr}
.lx-faq-a>div{overflow:hidden}
.lx-faq-a p{padding:0 22px 22px;max-width:62ch;color:var(--lx-muted);font-size:14.5px;line-height:1.65}

/* ---------- cta ---------- */
.lx-cta-wrap{padding-top:clamp(80px,10cqw,140px)}
.lx-cta{border-radius:clamp(18px,2.6cqw,32px);color:#fff;min-height:clamp(300px,34cqw,420px);display:flex;align-items:center;justify-content:center;text-align:center;padding:48px 24px}
.lx-cta-in{display:flex;flex-direction:column;align-items:center}
.lx-cta h2{font-size:clamp(32px,4.4cqw,56px);line-height:1.05;letter-spacing:-.03em;max-width:26ch;text-wrap:balance;text-shadow:0 2px 24px rgba(0,0,0,.3)}
.lx-cta p{margin-top:16px;max-width:52ch;font-size:15px;opacity:.82}
.lx-cta .lx-btn{margin-top:28px}
.lx-cta small{margin-top:16px;font-size:12px;opacity:.7}

/* ---------- footer ---------- */
.lx-footer{padding:clamp(72px,9cqw,120px) max(clamp(16px,10cqw,150px),calc((100cqw - var(--lx-max)) / 2 + 48px)) 36px}
.lx-foot-top{display:grid;grid-template-columns:1.6fr repeat(3,1fr);gap:32px}
.lx-foot-brand{display:flex;flex-direction:column;align-items:flex-start}
.lx-foot-brand p{margin-top:24px;color:var(--lx-ink2);font-size:14px;line-height:1.6}
.lx-socials{display:flex;gap:18px;margin-top:auto;padding-top:48px;color:var(--lx-ink2)}
.lx-socials a{transition:transform .25s,color .25s}
.lx-socials a:hover{transform:translateY(-2px);color:var(--lx-ink)}
.lx-foot-col{display:flex;flex-direction:column;align-items:flex-start;gap:14px;font-size:14px}
.lx-foot-col p{font-size:19px;color:var(--lx-muted);letter-spacing:-.01em;margin-bottom:4px}
.lx-foot-col a{color:var(--lx-ink2);transition:color .2s,transform .25s}
.lx-foot-col a:hover{color:var(--lx-ink);transform:translateX(2px)}
.lx-foot-bottom{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-top:64px;font-size:12.5px;color:var(--lx-muted)}
.lx-credit{display:inline-flex;align-items:center;gap:8px}
.lx-credit a{display:inline-flex;align-items:center;gap:8px;color:var(--lx-ink2)}
.lx-theme{display:inline-flex;padding:3px;border-radius:9px;background:var(--lx-soft2);font-size:11.5px}
.lx-theme i{font-style:normal;padding:4px 10px;border-radius:7px;color:var(--lx-muted);transition:background-color .3s,color .3s}
.lx-theme i[data-on=true]{background:var(--lx-card);color:var(--lx-ink);box-shadow:var(--lx-shadow)}

/* ---------- case detail ---------- */
.lx-detail{padding-top:clamp(8px,1.4cqw,20px)}
.lx-banner{position:relative;aspect-ratio:2.8/1;min-height:300px;border-radius:clamp(18px,2.6cqw,32px);color:#fff}
.lx-banner-copy{position:absolute;left:clamp(20px,4.5cqw,52px);bottom:clamp(20px,4cqw,44px);right:30%;text-align:left}
.lx-banner-copy h1{font-size:clamp(44px,6.8cqw,88px);line-height:1;letter-spacing:-.035em;text-shadow:0 2px 30px rgba(0,0,0,.25)}
.lx-banner-copy p{margin-top:14px;max-width:38ch;font-size:clamp(13px,1.3cqw,15px);opacity:.9}
.lx-chip-btn{position:absolute;display:grid;place-items:center;width:40px;height:40px;border-radius:11px;background:rgba(245,247,248,.9);color:#111618;transition:transform .25s,background-color .25s;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.lx-chip-btn:hover{transform:scale(1.07)}
.lx-chip-dark{background:rgba(14,16,18,.7);color:#fff}
.lx-banner-back{left:16px;top:16px}
.lx-banner-tag{top:16px;right:16px;height:32px;padding:0 12px;font-size:12.5px}
.lx-banner-next{right:16px;bottom:16px}
.lx-prose{max-width:620px;margin:0 auto;padding-top:clamp(40px,5cqw,64px)}
.lx-prose-sec+.lx-prose-sec{margin-top:clamp(40px,5cqw,60px)}
.lx-prose-lead{margin-top:18px;font-size:clamp(19px,1.9cqw,22px);line-height:1.42;letter-spacing:-.012em}
.lx-prose-body{margin-top:18px;color:var(--lx-muted);font-size:14.5px;line-height:1.7}
.lx-stack{display:flex;flex-wrap:wrap;gap:6px;margin-top:18px}
.lx-stack span{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:10px;background:var(--lx-soft);font-size:13px;color:var(--lx-ink2)}
.lx-next{display:grid;grid-template-columns:1fr 1.1fr;gap:6px;max-width:860px;margin:clamp(56px,7cqw,96px) auto 0;padding:6px;border-radius:22px;background:var(--lx-soft);transition:background-color .3s}
.lx-next:hover{background:var(--lx-soft2)}
.lx-next-copy{display:flex;flex-direction:column;gap:8px;padding:22px}
.lx-next-copy small{font-size:12px;color:var(--lx-muted)}
.lx-next-copy b{font-size:34px;letter-spacing:-.03em;line-height:1}
.lx-next-copy span{font-size:13.5px;line-height:1.6;color:var(--lx-ink2)}
.lx-next-img{min-height:180px;border-radius:17px;display:flex;align-items:center;justify-content:center;color:#fff}
.lx-next-img>canvas{transition:transform 1.2s cubic-bezier(.2,.8,.2,1)}
.lx-next:hover .lx-next-img>canvas{transform:scale(1.06)}

/* ---------- 404 ---------- */
.lx-404{display:flex;flex-direction:column;align-items:center;text-align:center;padding:clamp(28px,4cqw,56px) 0 clamp(40px,6cqw,80px)}
.lx-404-img{width:100%;max-width:760px;aspect-ratio:2.4/1;border-radius:28px;display:grid;place-items:center;color:#fff;margin-bottom:36px}
.lx-404-img>span{font-size:clamp(90px,16cqw,200px);line-height:1;letter-spacing:-.05em;color:transparent;-webkit-text-stroke:1.2px rgba(255,255,255,.85)}

/* ---------- motion ---------- */
@keyframes lx-up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes lx-fade{from{opacity:0}to{opacity:1}}
.lx-in{animation:lx-up .8s cubic-bezier(.2,.8,.2,1) both}
.lx-rv[data-rv="0"]{opacity:0;transform:translateY(22px)}
.lx-rv[data-rv="1"]{opacity:1;transform:none;transition:opacity .8s cubic-bezier(.2,.8,.2,1),transform .8s cubic-bezier(.2,.8,.2,1)}

/* ---------- narrow frames ---------- */
@container lx (max-width:860px){
.lx-svc{grid-template-columns:minmax(0,1fr)}
.lx-steps{grid-template-columns:repeat(2,1fr)}
.lx-proc-panel{grid-template-columns:1fr}
.lx-ins{grid-template-columns:1fr 1fr}
.lx-ins-card:nth-child(3){display:none}
.lx-foot-top{grid-template-columns:1fr 1fr 1fr}
.lx-foot-brand{grid-column:1/-1}
.lx-socials{padding-top:24px}
}
@container lx (max-width:720px){
.lx-nav{grid-template-columns:1fr auto;padding-top:16px;padding-bottom:16px}
.lx-links{display:none}
.lx-nav-end .lx-btn-sm{display:none}
.lx-burger{display:block}
.lx-nav .lx-drawer{grid-column:1/-1;display:flex;flex-direction:column;gap:4px;max-height:0;overflow:hidden;opacity:0;transition:max-height .45s cubic-bezier(.2,.8,.2,1),opacity .3s}
.lx-nav[data-open=true] .lx-drawer{max-height:420px;opacity:1}
.lx-drawer a{padding:12px 4px;font-size:22px;font-family:var(--lx-serif);border-bottom:1px solid var(--lx-line)}
.lx-drawer a[aria-current=page]{color:var(--lx-muted)}
.lx-drawer .lx-btn{margin:14px 0 6px;font-family:var(--lx-sans);font-size:14px;border:0}
.lx-cases{grid-template-columns:minmax(0,1fr)}
.lx-svc-points{grid-template-columns:1fr}
.lx-ins{grid-template-columns:1fr}
.lx-ins-card:nth-child(3){display:flex}
.lx-hero-vis{aspect-ratio:auto;height:360px}
.lx-hero-trust small{display:none}
.lx-banner{aspect-ratio:auto;height:380px}
.lx-banner-copy{right:20px}
.lx-stats-3{grid-template-columns:1fr}
.lx-next{grid-template-columns:1fr}
.lx-foot-top{grid-template-columns:1fr 1fr}
.lx-footer{padding-left:20px;padding-right:20px}
}
@container lx (max-width:440px){
.lx-stats{grid-template-columns:1fr}
.lx-steps{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;margin:0 -2px;padding:0 2px}
.lx-steps::-webkit-scrollbar{display:none}
.lx-step{flex:0 0 62%;scroll-snap-align:start}
.lx-wire{width:12px}
}

@media (prefers-reduced-motion:reduce){
.lx-root *,.lx-root *::before,.lx-root *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}
.lx-marquee-track{animation:none !important}
.lx-marquee{overflow-x:auto}
.lx-rv[data-rv="0"]{opacity:1;transform:none}
}
`
