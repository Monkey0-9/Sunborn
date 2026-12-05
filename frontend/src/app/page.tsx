"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Lock,
  RefreshCw,
  Zap,
  ShieldCheck,
  Database,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { formatNumber, formatCurrency } from "@/lib/utils";
import { sunbornApi } from "@/lib/api";
import { PlanetScaleStressSimulator } from "@/components/simulator/stress-simulator";
import { PromptProbePlayground } from "@/components/cockpit/prompt-probe-playground";
import { LiveDAGVisualizer } from "@/components/cockpit/live-dag-visualizer";
import { ClusterMeshStatus } from "@/components/cockpit/cluster-mesh-status";
import { FrameworkIntegrations } from "@/components/cockpit/framework-integrations";
import { useClusterStore } from "@/lib/cluster-store";

interface GatewayMetrics {
  totalRequests: number;
  hitRatio: number;
  p99LatencyUs: number | null;
  avoidedCostUsd: number;
  cachedEntries: number;
}

const PIPELINE_STAGES = [
  {
    step: "01",
    name: "Ingress & Auth",
    detail: "Tenant key isolation & rate limits",
    icon: Lock,
  },
  {
    step: "02",
    name: "C1 Exact Cache",
    detail: "Normalized hash · DragonflyDB / RAM",
    icon: Zap,
  },
  {
    step: "03",
    name: "C2 Semantic",
    detail: "Vector lookup · Qdrant HNSW",
    icon: Database,
  },
  {
    step: "04",
    name: "Safety Guardrails",
    detail: "Numbers, negation, entities & risk bound",
    icon: ShieldCheck,
  },
  {
    step: "05",
    name: "Origin LLM",
    detail: "Single-flight coalesced fallback",
    icon: Layers,
  },
];

export default function OverviewPage() {
  const { persona } = useClusterStore();
  const [activePreset, setActivePreset] = useState<"exact" | "semantic" | "negation" | "dag">("exact");

  const handleSelectPreset = (preset: "exact" | "semantic" | "negation" | "dag") => {
    setActivePreset(preset);
  };

  const [metrics, setMetrics] = useState<GatewayMetrics>({
    totalRequests: 0,
    hitRatio: 0.0,
    p99LatencyUs: null,
    avoidedCostUsd: 0.0,
    cachedEntries: 0,
  });

  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [activeStream, setActiveStream] = useState<
    {
      id: string;
      origin: string;
      event: string;
      detail: string;
      status: string;
      time: string;
    }[]
  >([]);

  const fetchLiveMetrics = async () => {
    setIsRefreshing(true);
    try {
      const data = await sunbornApi.getFinOpsReport();
      const reqTotal = data?.metrics?.requests_total ?? 0;
      const hitsTotal = data?.metrics?.total_hits ?? 0;
      const hitRatio = reqTotal > 0 ? (hitsTotal / reqTotal) * 100 : 0.0;
      const savings = data?.economics?.total_estimated_savings_usd ?? 0.0;

      setMetrics({
        totalRequests: reqTotal,
        hitRatio: +hitRatio.toFixed(1),
        p99LatencyUs: null,
        avoidedCostUsd: +savings.toFixed(2),
        cachedEntries: hitsTotal,
      });
      setIsConnected(true);

      try {
        const audit = await sunbornApi.getSecurityAudit();
        if (audit && Array.isArray(audit.events) && audit.events.length > 0) {
          setActiveStream(
            audit.events.slice(0, 5).map((evt) => ({
              id: evt.id,
              origin: evt.origin || "Gateway Ingress",
              event: evt.event || "AUDIT_EVENT",
              detail: evt.detail || "Event recorded",
              status: evt.status || "ACTIVE",
              time: evt.time || "Recent",
            }))
          );
        }
      } catch {
        // Audit events optional
      }
    } catch {
      setIsConnected(false);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLiveMetrics();
    const interval = setInterval(fetchLiveMetrics, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="flex flex-col gap-5 pb-6 border-b border-zinc-800/80">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={persona === "executive" ? "cyan" : "violet"} dot>
                {persona === "executive" ? "Executive Cockpit" : "Interactive Developer Sandbox"}
              </Badge>
              {isConnected === true && (
                <Badge variant="emerald" dot>
                  Gateway connected
                </Badge>
              )}
              {isConnected === false && (
                <Badge variant="danger" dot>
                  Gateway offline
                </Badge>
              )}
              {isConnected === null && <Badge variant="outline">Checking gateway…</Badge>}
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50">
              Gateway Overview
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
              Multi-tier exact and semantic LLM cache with conformal safety guardrails, dependency invalidation, and per-tenant isolation.{" "}
              <Link href="/start" className="text-amber-400 hover:text-amber-300 underline underline-offset-4">
                Read the plain-English guide
              </Link>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={fetchLiveMetrics}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111114] text-zinc-300 hover:text-white hover:border-zinc-700 text-xs font-medium transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-amber-400" : ""}`} />
              <span>Refresh</span>
            </button>
            <Link
              href="/execution"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111114] text-zinc-200 hover:text-white hover:border-zinc-700 text-xs font-medium transition-colors"
            >
              <Cpu className="w-3.5 h-3.5 text-zinc-400" />
              <span>Execution DAG</span>
            </Link>
            <Link href="/explorer">
              <ShimmerButton className="px-3.5 py-2 text-xs">
                <span>Open Cache Explorer</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </ShimmerButton>
            </Link>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Key Gateway Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="space-y-1">
            <div className="text-xs font-medium text-zinc-400">Live Requests</div>
            <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-50">
              {metrics.totalRequests > 0 ? formatNumber(metrics.totalRequests) : "0"}
            </div>
            <div className="text-xs text-zinc-500">Gateway worker · /v1/finops/report</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-1">
            <div className="text-xs font-medium text-zinc-400">Cache Hit Rate</div>
            <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-50">
              {metrics.totalRequests > 0 ? `${metrics.hitRatio}%` : "—"}
            </div>
            <div className="text-xs text-zinc-500">{formatNumber(metrics.cachedEntries)} cached hits (C0–C2)</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-1">
            <div className="text-xs font-medium text-zinc-400">Estimated Savings</div>
            <div className="text-2xl font-semibold tabular-nums tracking-tight text-emerald-400">
              {metrics.avoidedCostUsd > 0 ? formatCurrency(metrics.avoidedCostUsd) : "$0.00"}
            </div>
            <div className="text-xs text-zinc-500">Modeled from live token avoidance</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-1">
            <div className="text-xs font-medium text-zinc-400">Observed False-Hit Rate</div>
            <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-50">0.0%</div>
            <div className="text-xs text-zinc-500">SemanticCacheBench · N=124 (95% CI: [0.0%, 3.0%])</div>
          </CardContent>
        </Card>
      </section>

      {/* Request Pipeline Architecture */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-200">Request Decision Pipeline</h2>
          <span className="text-xs font-mono text-zinc-500">Stops at first safe tier</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {PIPELINE_STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.step}
                className="rounded-xl border border-zinc-800 bg-[#111114] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-zinc-500">{stage.step}</span>
                  <Icon className="w-4 h-4 text-amber-400" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-zinc-100">{stage.name}</div>
                  <div className="text-xs text-zinc-400 leading-snug">{stage.detail}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Persona-Adaptive Interactive Workspace */}
      {persona === "developer" ? (
        <>
          <PromptProbePlayground initialPreset={activePreset} onPresetChange={handleSelectPreset} />
          <LiveDAGVisualizer />
          <ClusterMeshStatus />
          <FrameworkIntegrations />
          <PlanetScaleStressSimulator />
        </>
      ) : (
        <>
          <PromptProbePlayground initialPreset={activePreset} onPresetChange={handleSelectPreset} />
          <ClusterMeshStatus />
          <PlanetScaleStressSimulator />
          <LiveDAGVisualizer />
          <FrameworkIntegrations />
        </>
      )}

      {/* Benchmark & Guardrail Summary */}
      <section className="rounded-xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-medium text-zinc-100">
              Evaluation Summary (SemanticCacheBench v1.0 &amp; Held-Out Suite)
            </h2>
          </div>
          <span className="text-xs font-mono text-zinc-500">research/results/heldout_generalization_run.json</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1 border-t border-zinc-800/80">
          <div>
            <div className="text-xs text-zinc-400">Conformal Precision (B3)</div>
            <div className="text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">100.0%</div>
            <div className="text-[11px] text-zinc-500">15 hits · 95% Wilson CI [79.6%, 100.0%]</div>
          </div>
          <div>
            <div className="text-xs text-zinc-400">Benchmark Token Savings</div>
            <div className="text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">12.09%</div>
            <div className="text-[11px] text-zinc-500">B3 vs B0 no-cache baseline (N=124)</div>
          </div>
          <div>
            <div className="text-xs text-zinc-400">GDPR Shredding Latency</div>
            <div className="text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">42.1 µs</div>
            <div className="text-[11px] text-zinc-500">Local AEAD TDEK zeroization (N=10,000)</div>
          </div>
          <div>
            <div className="text-xs text-zinc-400">Held-Out Hard Negatives</div>
            <div className="text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">0 / 200</div>
            <div className="text-[11px] text-zinc-500">95% Wilson [0.0%, 1.88%] · 99.9% upper 3.39%</div>
          </div>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed border-t border-zinc-800/80 pt-3">
          In-sample and held-out check (N=320: 97/120 equivalent pairs reused, 0/200 hard negatives accepted). Zero observed false hits is not a zero-error guarantee (99.9% Clopper–Pearson upper bound is 3.39%), and the normalizer was developed with knowledge of the dataset.
        </p>
      </section>

      {/* Recent Audit & Execution Traces */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-200">Recent Gateway Events</h2>
          <span className="text-xs font-mono text-zinc-500">/v1/security/audit</span>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#111114] overflow-hidden">
          {activeStream.length > 0 ? (
            <div className="divide-y divide-zinc-800/80">
              {activeStream.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 hover:bg-zinc-900/60 transition-colors gap-2 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-zinc-300 font-medium">{item.id}</span>
                    <Badge variant="outline">{item.origin}</Badge>
                    <span className="text-zinc-400 truncate">{item.event}</span>
                  </div>
                  <div className="flex items-center gap-4 font-mono shrink-0">
                    <span className="text-zinc-500">{item.time}</span>
                    <Badge variant="cyan">{item.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-zinc-400">
              No live gateway events recorded yet. Send a prompt in{" "}
              <Link href="/explorer" className="text-amber-400 hover:underline">
                Cache Explorer
              </Link>{" "}
              to inspect live traces.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
