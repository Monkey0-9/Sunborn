"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertCircle,
  Layers,
  Search,
  Zap,
  Cpu,
  BarChart3,
  Flame,
  Globe,
  Radio,
  Lock,
  GitBranch,
  UserCheck,
  Server,
  X,
  Menu,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  Sliders,
  ChevronDown,
  Compass,
  Key as KeyIcon,
} from "lucide-react";
import { cn, extractVectorClockEpoch } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { CommandMenu } from "@/components/ui/command-menu";
import { API_BASE_URL } from "@/lib/api";
import { useClusterStore, setPersona, setCurrency, setByokApiKey, setActiveTenant } from "@/lib/cluster-store";

export function Header() {
  const pathname = usePathname();
  const clusterState = useClusterStore();
  const { persona, currency, byokApiKey, activeTenant, isSimulated, circuitBreaker } = clusterState;
  const [showByokModal, setShowByokModal] = useState<boolean>(false);
  const [tempKey, setTempKey] = useState<string>("");
  const [gatewayStatus, setGatewayStatus] = useState<"live" | "offline">("offline");
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [epoch, setEpoch] = useState<number | null>(null);
  const [sessionAuth, setSessionAuth] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);

  const runDiagnosticsProbe = async () => {
    setIsProbing(true);
    setProbeResult(null);
    const start = performance.now();
    try {
      const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      const elapsed = Math.round((performance.now() - start) * 10) / 10;
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setGatewayStatus("live");
        setPingMs(elapsed);
        setProbeResult(
          `PROBE SUCCESS (HTTP 200) · RTT: ${elapsed}ms · Service: ${data.service || "sunborn-gateway"} · Status: ${data.status || "healthy"}`
        );
      } else {
        setGatewayStatus("offline");
        setProbeResult(`PROBE FAILED: Received HTTP ${res.status}`);
      }
    } catch (err: any) {
      setGatewayStatus("offline");
      setProbeResult(`PROBE ERROR: ${err.message || "Connection refused"}. Gateway offline.`);
    } finally {
      setIsProbing(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const checkGateway = async () => {
      const start = performance.now();
      try {
        const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/health`, {
          cache: "no-store",
          signal: AbortSignal.timeout(1500),
        });
        const elapsed = Math.round((performance.now() - start) * 10) / 10;
        if (res.ok) {
          setGatewayStatus("live");
          setPingMs(elapsed);
        } else {
          setGatewayStatus("offline");
          setPingMs(null);
        }
      } catch {
        setGatewayStatus("offline");
        setPingMs(null);
      }
    };

    // Cluster status is an authenticated endpoint. Asking for it with no credential
    // produces a guaranteed 401 on every public page, so wait until we know the
    // visitor is authenticated (cookie session or a key they supplied in this tab).
    const loadClusterEpoch = async () => {
      try {
        const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/v1/cluster/status`, {
          cache: "no-store",
          headers: byokApiKey ? { "x-api-key": byokApiKey } : undefined,
          signal: AbortSignal.timeout(1500),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setEpoch(extractVectorClockEpoch(data?.vector_clock));
      } catch {
        // Epoch stays unreported rather than showing an invented number.
      }
    };

    const checkSession = async (): Promise<boolean> => {
      try {
        const res = await fetch("/api/auth", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const authenticated = !!data.authenticated;
          setSessionAuth(authenticated);
          return authenticated;
        }
      } catch {
        setSessionAuth(false);
      }
      return false;
    };

    const bootstrap = async () => {
      checkGateway();
      const authenticated = await checkSession();
      if (!cancelled && (authenticated || byokApiKey)) await loadClusterEpoch();
    };

    bootstrap();
    const interval = setInterval(checkGateway, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [byokApiKey]);

  const navItems = [
    { name: "Start here", href: "/start", icon: Compass },
    { name: "Overview", href: "/", icon: Activity },
    { name: "Cache Explorer", href: "/explorer", icon: Search },
    { name: "Semantic Studio", href: "/knowledge", icon: Layers },
    { name: "Execution DAG", href: "/execution", icon: Cpu },
    { name: "FinOps ROI", href: "/finops", icon: BarChart3 },
    { name: "Learning Control", href: "/learning", icon: GitBranch },
    { name: "Governance", href: "/governance", icon: Flame },
    { name: "Security", href: "/security", icon: Lock },
    { name: "Ceremony", href: "/ceremony", icon: Globe },
  ];

  return (
    <>
      <header role="banner" className="sticky top-0 z-40 w-full border-b border-zinc-800 bg-[#09090b]/95 backdrop-blur-sm">
        {isSimulated && gatewayStatus !== "live" && (
          <aside aria-label="Simulation Mode Alert" className="w-full bg-amber-500/10 border-b border-amber-500/20 text-amber-300 px-4 py-1 text-xs font-mono flex items-center justify-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Simulation mode active — gateway offline or unauthenticated; actions are local sandbox demonstrations.</span>
          </aside>
        )}
        <div className="px-4 sm:px-6">
          <div className="flex items-center justify-between h-14 gap-4">
            {/* Left Brand + Status */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label="Toggle Mobile Navigation Menu"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden p-1.5 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white transition-colors"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>

              <Link href="/" className="flex items-center gap-2.5 shrink-0 rounded-lg px-1 py-0.5">
                <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-zinc-100 text-zinc-950">
                  <Zap className="w-4 h-4 fill-current" />
                </div>
                <span className="font-semibold text-sm tracking-tight text-zinc-100">Sunborn</span>
              </Link>

              <span className="hidden sm:inline-block h-4 w-px bg-zinc-800" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setShowDiagnostics(true)}
                title="View gateway diagnostics and subsystem status"
                className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono whitespace-nowrap transition-colors cursor-pointer"
              >
                <span className="sr-only">Open cluster diagnostics: Gateway status</span>
                <span
                  className={cn(
                    "inline-block h-1.5 w-1.5 rounded-full shrink-0",
                    circuitBreaker === "OPEN"
                      ? "bg-red-500"
                      : gatewayStatus === "live"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  )}
                  aria-hidden="true"
                />
                <span className="text-zinc-300">
                  {circuitBreaker === "OPEN"
                    ? "Circuit Open"
                    : gatewayStatus === "live"
                    ? pingMs !== null
                      ? `Gateway · ${pingMs}ms`
                      : "Gateway · Live"
                    : isSimulated
                    ? "Simulation"
                    : "Standby"}
                </span>
              </button>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Currency Mode"
                className="hidden xl:flex items-center p-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs font-mono"
              >
                <button
                  type="button"
                  onClick={() => setCurrency("INR")}
                  className={cn(
                    "px-2 py-1 rounded text-[11px] font-medium transition-colors",
                    currency === "INR" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
                  )}
                  aria-pressed={currency === "INR"}
                >
                  ₹ INR
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency("USD")}
                  className={cn(
                    "px-2 py-1 rounded text-[11px] font-medium transition-colors",
                    currency === "USD" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
                  )}
                  aria-pressed={currency === "USD"}
                >
                  $ USD
                </button>
              </div>

              <div
                role="group"
                aria-label="Console View Mode"
                className="hidden md:flex items-center p-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setPersona("executive")}
                  className={cn(
                    "px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors",
                    persona === "executive" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
                  )}
                  aria-pressed={persona === "executive"}
                  aria-label="Switch to Executive Cockpit view"
                >
                  Executive Cockpit
                </button>
                <button
                  type="button"
                  onClick={() => setPersona("developer")}
                  className={cn(
                    "px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors",
                    persona === "developer" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
                  )}
                  aria-pressed={persona === "developer"}
                  aria-label="Switch to Developer Sandbox view"
                >
                  Developer Sandbox
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowByokModal(true)}
                className={cn(
                  "hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-mono whitespace-nowrap transition-colors",
                  byokApiKey
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                    : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700"
                )}
                aria-label="Configure BYOK API Key"
              >
                <KeyIcon className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span>{byokApiKey ? "BYOK Active" : "BYOK"}</span>
              </button>

              <CommandMenu />

              <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs font-mono">
                <span className="text-zinc-400">Tenant:</span>
                <select
                  aria-label="Active Multi-Tenant Scope"
                  value={activeTenant}
                  onChange={(e) => setActiveTenant(e.target.value)}
                  className="bg-transparent text-zinc-200 font-medium cursor-pointer rounded focus:outline focus:outline-2 focus:outline-amber-400"
                >
                  <option value="tenant-enterprise-fintech" className="bg-zinc-950 text-zinc-100">
                    fintech-prod
                  </option>
                  <option value="tenant-healthcare-ai" className="bg-zinc-950 text-zinc-100">
                    healthcare-prod
                  </option>
                  <option value="tenant-autonomous-agent" className="bg-zinc-950 text-zinc-100">
                    agent-cluster
                  </option>
                </select>
              </div>

              <Link
                href="/login"
                aria-label={sessionAuth ? "Session active" : "Sign in"}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors",
                  sessionAuth
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800"
                )}
              >
                <UserCheck className="w-3.5 h-3.5 text-zinc-400" />
                <span className="hidden sm:inline">{sessionAuth ? "Session Active" : "Sign in"}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-zinc-800 bg-[#09090b] px-4 py-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors border",
                      isActive
                        ? "bg-zinc-800 border-zinc-700 text-zinc-100"
                        : "bg-zinc-900/60 border-zinc-800/80 text-zinc-400 hover:text-zinc-100"
                    )}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Desktop Left Navigation Sidebar (Anthropic / OpenAI Console style) */}
      <aside
        aria-label="Sidebar Navigation"
        className="hidden lg:flex lg:flex-col lg:justify-between lg:fixed lg:top-14 lg:left-0 lg:bottom-0 lg:w-56 border-r border-zinc-800 bg-[#09090b] z-30 px-3 py-4 overflow-y-auto"
      >
        <nav role="navigation" aria-label="Main Navigation" className="space-y-5">
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Platform
            </div>
            {navItems.slice(1, 5).map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-zinc-800/90 text-zinc-50"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                  )}
                >
                  <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-amber-400" : "text-zinc-500")} />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Operations
            </div>
            {navItems.slice(5).map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-zinc-800/90 text-zinc-50"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                  )}
                >
                  <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-amber-400" : "text-zinc-500")} />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Guide
            </div>
            {navItems.slice(0, 1).map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-zinc-800/90 text-zinc-50"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                  )}
                >
                  <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-amber-400" : "text-zinc-500")} />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="pt-4 mt-4 border-t border-zinc-800/80 px-2.5 space-y-1.5 text-[11px] font-mono text-zinc-400">
          <div className="flex items-center justify-between">
            <span>Cluster Epoch</span>
            <span className="text-zinc-300">#{epoch ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Control Plane</span>
            <span className="text-zinc-300">v1.0.0</span>
          </div>
        </div>
      </aside>

      {/* Global Infrastructure Diagnostics & Topology Modal */}
      {showDiagnostics && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="diagnostics-modal-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setShowDiagnostics(false);
            }
          }}
        >
          <div className="relative w-full max-w-2xl bg-[#050814] border border-white/20 rounded-2xl shadow-2xl overflow-hidden font-mono text-xs">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-slate-900/80">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                  <Server className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="diagnostics-modal-title" className="text-sm font-bold text-white tracking-tight">
                    Sunborn Infrastructure Topology & Diagnostics
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    L6/L7 Reverse Proxy · Non-Accelerator Authority · Multi-Region Mesh
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDiagnostics(false)}
                aria-label="Close diagnostics dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              <div className="p-4 rounded-xl bg-slate-900/90 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span className={cn("w-2 h-2 rounded-full", gatewayStatus === "live" ? "bg-emerald-400 animate-pulse" : "bg-amber-400")} />
                    Gateway endpoint: configured by SUNBORN_GATEWAY_URL
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Live probe through the server-side BFF. No endpoint is assumed here.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={runDiagnosticsProbe}
                  disabled={isProbing}
                  className="inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-semibold transition-all disabled:opacity-50"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", isProbing && "animate-spin")} />
                  <span>{isProbing ? "Probing..." : "Run Active Probe"}</span>
                </button>
              </div>

              {probeResult && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-amber-500/40 text-amber-300 text-[11px]">
                  {probeResult}
                </div>
              )}

              {/* Subsystem Tiers */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Operational Tiers & Durability Subsystems
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-white font-semibold">Tier 0/1: Exact Cache</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-slate-300 border border-white/15">CONFIGURED</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      FinOps-GDSF RAM + DragonflyDB (P99: Sub-ms target).
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-white font-semibold">Tier 2: Semantic Vector</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-slate-300 border border-white/15">CONFIGURED</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Qdrant HNSW with a risk bound calibrated per policy; enabled only when the vector backend is configured.
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-white font-semibold">Tier 3: Execution DAG</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-slate-300 border border-white/15">CONFIGURED</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      RFC 6962 SHA-256 Merkle Inclusion Proofs.
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/70 border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-white font-semibold">Tier 4: Durable Authority</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-white/5 text-slate-300 border border-white/15">CONFIGURED</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      RPO=0 Transactional Outbox + Rebuild Hydration Engine.
                    </div>
                  </div>
                </div>
              </div>

              {/* Security Boundary */}
              <div className="p-4 rounded-xl bg-slate-900/50 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    Zero-Trust Cryptographic Envelope
                  </span>
                  <span className="text-emerald-400 font-bold">AES-256-GCM AEAD</span>
                </div>
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  Tenant Data Encryption Keys (TDEK) wrapped under master KEK. Cryptographic shredding executes in O(1) time under GDPR Article 17.
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-white/10 bg-slate-900/60 flex items-center justify-between text-[11px] text-slate-400">
              <span>Cluster epoch: {epoch !== null ? `#${epoch}` : "not reported"}</span>
              <button
                onClick={() => setShowDiagnostics(false)}
                className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors font-semibold"
              >
                Close HUD
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BYOK Session Key Modal */}
      {showByokModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="byok-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
        >
          <div className="relative w-full max-w-md rounded-2xl bg-slate-950 border border-white/10 p-6 space-y-4 shadow-2xl font-sans">
            <div className="flex items-center justify-between">
              <h2 id="byok-modal-title" className="text-base font-bold text-white flex items-center gap-2">
                <KeyIcon className="w-4 h-4 text-amber-400" aria-hidden="true" />
                BYOK (Bring Your Own Key) Session
              </h2>
              <button
                type="button"
                onClick={() => setShowByokModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
                aria-label="Close BYOK dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Attach an active Sunborn API key to client requests for authenticated multi-tenant routing. Session keys remain strictly in-memory.
            </p>

            <div className="space-y-1.5 font-mono text-xs">
              <label htmlFor="byok-input" className="text-slate-300 font-semibold">
                GATEWAY API KEY
              </label>
              <input
                id="byok-input"
                type="password"
                value={tempKey}
                onChange={(e) => setTempKey(e.target.value)}
                placeholder="sb_live_..."
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {byokApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setByokApiKey(null);
                    setTempKey("");
                    setShowByokModal(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-950/40 text-xs font-mono"
                >
                  Clear Key
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (tempKey.trim()) {
                    setByokApiKey(tempKey.trim());
                  }
                  setShowByokModal(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-mono font-semibold"
              >
                Save Key
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
