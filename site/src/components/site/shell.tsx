"use client";

import * as React from "react";
import { BrandMark, Icon } from "./icons";
import { useScrollReveal } from "./hooks";
import { BASE_PATH, REPO_URL, blob } from "@/lib/site";

type Page = "home" | "playground";

export function Shell({ page, children }: { page: Page; children: React.ReactNode }) {
  useScrollReveal();
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav page={page} />
      <main id="main">{children}</main>
      <Footer page={page} />
    </>
  );
}

function Nav({ page }: { page: Page }) {
  const home = `${BASE_PATH}/`;
  const playground = `${BASE_PATH}/playground/`;
  const sec = (id: string) => (page === "home" ? `#${id}` : `${home}#${id}`);
  const links = [
    { label: "How it works", href: sec("process") },
    { label: "Inside", href: sec("services") },
    { label: "Evidence", href: sec("cases") },
    { label: "FAQ", href: sec("faq") },
    { label: "Playground", href: playground, current: page === "playground" },
  ];

  const [scrolled, setScrolled] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onResize = () => window.innerWidth > 900 && setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return (
    <header className="nav" data-scrolled={scrolled || open ? "" : undefined}>
      <div className="wrap nav-in">
        <a className="brand" href={page === "home" ? "#top" : home} aria-label="Sunborn home">
          <BrandMark />
          Sunborn
        </a>
        <nav className="nav-links" aria-label="Main">
          {links.map((l) => (
            <a key={l.label} href={l.href} aria-current={l.current ? "page" : undefined}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="nav-cta">
          <a className="btn btn-ghost btn-sm" href={REPO_URL}>
            <Icon name="github" size={15} />
            GitHub
          </a>
          {page === "home" ? (
            <a className="btn btn-primary btn-sm" href={playground}>
              Explore Playground
            </a>
          ) : (
            <a className="btn btn-line btn-sm" href={home}>
              Overview
            </a>
          )}
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="nav-sheet"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <Icon name={open ? "x" : "menu"} size={20} />
          </button>
        </div>
      </div>
      {open ? (
        <div className="sheet" id="nav-sheet">
          {links.map((l) => (
            <a key={l.label} className="sheet-link" href={l.href} onClick={() => setOpen(false)}>
              {l.label}
              <Icon name="arrow" size={18} />
            </a>
          ))}
          <a className="btn btn-line btn-lg" href={REPO_URL}>
            <Icon name="github" size={16} />
            View on GitHub
          </a>
        </div>
      ) : null}
    </header>
  );
}

function Footer({ page }: { page: Page }) {
  const home = `${BASE_PATH}/`;
  const playground = `${BASE_PATH}/playground/`;
  const sec = (id: string) => (page === "home" ? `#${id}` : `${home}#${id}`);
  const cols = [
    {
      title: "Product",
      links: [
        { label: "Overview", href: home },
        { label: "Playground", href: playground },
        { label: "How it works", href: sec("process") },
        { label: "Evidence", href: sec("cases") },
      ],
    },
    {
      title: "Run it",
      links: [
        { label: "Quickstart", href: blob("docs/QUICKSTART.md") },
        { label: "Docker Compose", href: blob("deploy/docker-compose.yml") },
        { label: "Site README", href: blob("site/README.md") },
      ],
    },
    {
      title: "Evidence",
      links: [
        { label: "Adversarial run", href: blob("research/results/adversarial_run.json") },
        { label: "Held-out benchmark", href: blob("research/results/heldout_generalization_run.json") },
        { label: "Gateway performance", href: blob("benchmarks/results/gateway_performance_run.json") },
      ],
    },
  ];
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <a className="brand" href={home}>
              <BrandMark />
              Sunborn
            </a>
            <p>A semantic cache for LLM APIs. It answers repeats from cache and refuses reuse when the meaning changed.</p>
          </div>
          {cols.map((c) => (
            <div key={c.title}>
              <h4>{c.title}</h4>
              <ul>
                {c.links.map((l) => (
                  <li key={l.label}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="footer-base">
          <span>Sunborn · Apache 2.0 · Rust gateway with Postgres, Dragonfly and Qdrant</span>
          <a className="link" href={REPO_URL}>
            Source on GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
