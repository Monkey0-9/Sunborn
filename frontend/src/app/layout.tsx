import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import React from "react";
import "./globals.css";
import { Header } from "@/components/layout/header";
import { PlainPageBand } from "@/components/layout/plain-page-band";

export const metadata: Metadata = {
  title: "Sunborn | Autonomous AI Execution & Conformal Semantic Cache",
  description:
    "Enterprise Multi-Tenant Semantic Caching and Proof-Carrying Temporal Reuse Platform for Autonomous AI Agents.",
};

// The nonce-based CSP requires request-time rendering; a cached HTML shell would
// ship script tags generated without the current request's nonce. Declared here
// so the segment config is explicit rather than inferred from `headers()` alone.
export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Reading a request header opts every route into dynamic rendering. That is a
  // prerequisite for the nonce-based CSP in `src/middleware.ts`: Next.js only
  // stamps its framework and page bundles with the nonce during request-time
  // rendering. A statically prerendered page would ship un-nonced <script> tags,
  // which `script-src 'nonce-…' 'strict-dynamic'` blocks outright.
  //
  // The trade is explicit: per-request rendering in exchange for a policy that
  // actually stops injected inline script. The value is read by Next.js itself
  // from the CSP header, so nothing here needs to forward it.
  await headers();

  return (
    <html lang="en" className="dark scroll-smooth">
      <body className="min-h-screen bg-[#09090b] text-zinc-100 font-sans antialiased selection:bg-amber-500/25 selection:text-amber-200 relative overflow-x-hidden">
          <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(ellipse_80%_40%_at_50%_-10%,rgba(245,158,11,0.04),transparent)]" />

          {/* Keyboard bypass mechanism (WCAG 2.4.1). Visible only when focused. */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-zinc-100 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-zinc-950"
          >
            Skip to main content
          </a>

          {/* Navigation Header & Sidebar */}
          <Header />

          {/* Main Workspace Container */}
          <div className="lg:pl-56">
          <main
            id="main-content"
            tabIndex={-1}
            className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 relative z-10"
          >
            <PlainPageBand />
            {children}
          </main>

          {/* Enterprise Footer */}
          <footer className="w-full border-t border-zinc-800 bg-[#09090b] py-10 mt-16 text-xs font-mono relative z-10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 border-b border-zinc-800/80">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span className="font-semibold text-sm tracking-tight text-zinc-100">SUNBORN GATEWAY</span>
                  </div>
                  <p className="text-zinc-400 text-[11px] leading-relaxed">
                    Multi-tier exact and semantic LLM cache with conformal safety guardrails, dependency invalidation, and per-tenant key isolation.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Specifications</div>
                  <ul className="space-y-1 text-slate-400 text-[11px]">
                    <li>• RFC 6962 SHA-256 Merkle Provenance</li>
                    <li>• GDPR Article 17 Cryptographic Shredding</li>
                    <li>• Conformal abstention (calibrated per policy)</li>
                    <li>• Roaring Bitmap SIMD Reverse Index</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Architecture Tiers</div>
                  <ul className="space-y-1 text-slate-400 text-[11px]">
                    <li>• Tier 0/1: In-Memory FinOps-GDSF + DragonflyDB</li>
                    <li>• Tier 2: Qdrant Vector Conformal Search</li>
                    <li>• Tier 3: Deterministic Agent Execution DAG</li>
                    <li>• Tier 4: PostgreSQL Outbox Write-Behind</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Deployment facts</div>
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Live health:</span>
                      <a href="/start" className="text-amber-300 font-bold underline underline-offset-2">Check here</a>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Release state:</span>
                      <span className="text-white">Stage 0 controlled pilot</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">License:</span>
                      <span className="text-white">Apache 2.0</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 text-[11px] text-slate-400">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-slate-500"></span>
                  </span>
                  <span>Status is not asserted in this footer — open “Start here” for a live check.</span>
                </div>
                <div>
                  <span>Sunborn © 2026 · Apache 2.0 · see docs/STATUS.md for the release verdict</span>
                </div>
              </div>
            </div>
          </footer>
          </div>
      </body>
    </html>
  );
}
