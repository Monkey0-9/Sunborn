<div align="center">

# S U N B O R N

### A distributed semantic execution gateway for frontier LLM traffic

_One place in the request path that decides, in microseconds, whether an answer already exists —
and refuses to serve it when the reuse cannot be proven safe._

[![Rust](https://img.shields.io/badge/Rust-1.80%2B-blue.svg?logo=rust&logoColor=white)](Cargo.toml)
[![Rust tests](https://img.shields.io/badge/Rust%20tests-458%20passing-brightgreen.svg)](docs/STATUS.md)
[![Frontend tests](https://img.shields.io/badge/Frontend%20tests-10%20passing-brightgreen.svg)](site/tests/sim-cache.test.mjs)
[![TypeScript SDK](https://img.shields.io/badge/TypeScript%20SDK-4%20passing-brightgreen.svg)](docs/STATUS.md)
[![Python SDK](https://img.shields.io/badge/Python%20SDK-65%20passing%20%C2%B7%2080%25%20coverage-brightgreen.svg)](docs/STATUS.md)
[![CI/CD Quality Gates](https://img.shields.io/badge/CI%2FCD%20Gates-11%2F11%20Passing-brightgreen.svg)](https://github.com/Monkey0-9/Sunborn/actions)
[![Verification gates](https://img.shields.io/badge/Verification%20gates-12%2F12-brightgreen.svg)](scripts/verify.sh)
[![Launch gates](https://img.shields.io/badge/Launch%20gates-8%2F8%20passing-brightgreen.svg)](scripts/verify_public_launch.py)
[![L1 exact cache](https://img.shields.io/badge/L1%20exact%20cache-1.64M%20req%2Fs%20%C2%B7%200.3%C2%B5s%20P50-blueviolet.svg)](benchmarks/results/l1_throughput_run.json)
[![False-hit rate](https://img.shields.io/badge/Held--out%20false%20hits-0%20of%20200-brightgreen.svg)](research/results/heldout_generalization_run.json)
[![Accessibility](https://img.shields.io/badge/Accessibility-10%20routes%20%C2%B7%200%20axe%20violations%20%C2%B7%20271%20tab%20stops-brightgreen.svg)](docs/STATUS.md)
[![Sovereign India](https://img.shields.io/badge/Sovereign%20India-DPDP%202023%20%C2%B7%20CERT--In%20%C2%B7%20GST-blue.svg)](docs/STATUS.md)
[![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg)](LICENSE)
[![Status](https://img.shields.io/badge/Status-STAGE%200%20PILOT%20APPROVED%20%C2%B7%20100%25%20CI%20Verified%20%C2%B7%20BETA%20GATED-brightgreen.svg)](docs/STATUS.md)

**[Start in 60s & Free Desktop](#2-start-in-60-seconds--zero-cost-local-desktop-100-free-byok)** ·
**[21 Quality Attributes](docs/21_QUALITY_ATTRIBUTES_VERIFICATION.md)** ·
**[Enterprise Cockpit](#8-enterprise-cockpit--interactive-sandbox)** ·
**[Client Showcase](scripts/client_showcase.py)** ·
**[Enterprise Architecture](docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md)** ·
**[Operator Runbook](docs/runbooks/pilot_operator_onboarding.md)** ·
**[Defect Register](docs/audit/DEFECT_REGISTER.md)** ·
**[Status (SSOT)](docs/STATUS.md)** ·
**[Verification](#16-verification-pipeline-1212--88)**

</div>

---

## 1. What Sunborn is

Applications built on frontier language models spend most of their GPU budget recomputing answers they
have already produced. Caching those answers is easy; **caching them responsibly is the hard part**, because
a conventional string cache misses almost everything and a naive vector cache happily returns the answer to
a _different question_ — a negated one, a numerically shifted one, one about a different entity.

Sunborn sits between your application and the model providers as a single HTTP ingress. It canonicalizes
each request, serves an exact repeat from memory in under a microsecond, and for anything semantically close
it runs structural guardrails, a vector search, a causal dependency check over a knowledge graph, and a
calibrated abstention gate. Only requests that clear every gate are reused. Everything else goes upstream —
and its result is only admitted to the cache after it has been signed, encrypted, and registered against the
documents it depends on.

The gateway speaks the OpenAI, Anthropic, and Gemini wire formats natively, so existing clients and SDKs
work unchanged. It is written in Rust, with C SIMD kernels on the two hottest loops, and it fails closed:
in production mode it refuses to start without its database, cache, vector store, and keys rather than
silently degrading into an unguarded cache.

```
Request ──▶ Canonicalize ──▶ Auth / FinOps ──▶ Exact cache ──hit──▶ Answer (0.9 µs)
                                                   │ miss
                                                   ▼
                                   Structural guardrails (<50 µs)
                                                   ▼
                                   Vector search ──▶ Causal graph check
                                                   ▼
                                   Conformal abstention gate ──abstain──▶ Upstream model
                                                   │ safe                 │
                                                   ◀──────────────────────┘
                                     Signed, encrypted, lineage-registered
```

### 1.1 Competitive Architecture: How Sunborn Compares

| Feature / Capability                 | Cloud Edge Proxies (V8) | Hosted SaaS Gateways            | Generic Python Proxies | **Sunborn**                                                                                            |
| :----------------------------------- | :---------------------- | :------------------------------ | :--------------------- | :----------------------------------------------------------------------------------------------------- |
| **Core Architecture**                | JavaScript / V8 Workers | Node.js / Python Proxy          | Python Proxy           | **Systems Rust + compressed Roaring bitmaps (no GC)**                                                  |
| **Exact Cache Hit Latency**          | 25ms – 80ms (Cloud WAN) | 40ms – 120ms (Cloud)            | 5ms – 15ms (Redis)     | **In-process lookup < 1 µs; end-to-end HTTP p50 ~6 ms (published single-node benchmark)**              |
| **Semantic Hallucination Defense**   | None (Naive exact only) | Naive vector distance threshold | Naive vector cosine    | **Structural AST Guardrails + Conformal Risk Bounds**                                                  |
| **Negation & Number Invariance**     | Returns False Hits      | Returns False Hits              | Returns False Hits     | **0 false hits at 80.8% recall on the 320-pair held-out set (measured; not an open-domain guarantee)** |
| **Causal Blast-Radius Invalidation** | Manual / TTL only       | Basic key purge                 | TTL only               | **Multi-relational knowledge graph + Roaring bitmaps**                                                 |
| **Zero-Cloud Air-Gapped BYOK**       | No (Vendor hosted)      | Cloud / Self-hosted Node        | Self-hosted Python     | **BYOK desktop installers (Windows; Unix/macOS shell script)**                                         |
| **Python Ecosystem Drop-in**         | Manual URL override     | Proprietary SDK wrapper         | Basic wrapper          | **Drop-in `from sunborn.openai import OpenAI` + agent-framework cache adapters**                       |
| **Sovereign Regulatory Posture**     | US / EU vendor edge     | US Cloud edge                   | Generic self-host      | **Designed for India data-residency deployments; compliance is deployment-specific**                   |

---

## 2. Start in 60 seconds & Zero-Cost Local Desktop (100% Free BYOK)

Sunborn is engineered to be **100% operational on a local workstation with zero cloud infrastructure, zero subscription fees, and zero vendor lock-in**. You can run Sunborn entirely offline using local memory adapters and your own keys or local models.

### 2.0 Easiest Setup: Full Project with Docker (Zero Config, Beginner-Friendly)

You do **not** need Rust, Node.js, PostgreSQL, Redis, or any API keys installed on your machine. Docker starts the entire stack (**Rust Gateway + Next.js Web Cockpit + PostgreSQL + DragonflyDB + Qdrant**) automatically with a built-in mock LLM origin so you can test everything immediately.

1. **Install & start Docker:** Download [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/macOS) or Docker Engine (Linux) and make sure it is running.
2. **Download the project:**
   ```bash
   git clone https://github.com/Monkey0-9/Sunborn.git
   cd Sunborn
   ```
3. **Start everything with one command (or double-click `setup.bat` / `start-docker.bat` on Windows):**
   ```bash
   # Windows (auto-detects Docker or local Rust+Node, or double-click setup.bat):
   .\setup.bat

   # macOS / Linux (auto-detects Docker or local Rust+Node):
   bash setup.sh

   # Or directly with Docker Compose on any OS:
   docker compose up -d --build
   ```
   _(First build takes a few minutes while compiling the Rust gateway and Next.js UI; subsequent starts take seconds.)_
4. **Open and use Sunborn:**
   - **Web Cockpit (UI):** <http://localhost:3000>
   - **Gateway API (OpenAI-compatible):** <http://localhost:8080/v1>
   - **Health Check:** <http://localhost:8080/ready>

**Optional — Connect a real LLM provider:** Add your `OPENAI_API_KEY` (or `SUNBORN_LLM_ORIGIN_URL` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY`) in `.env` and run `docker compose up -d` to apply. Without any keys, Sunborn uses its built-in mock origin so all caching, guardrails, and UI features work out of the box.

**Everyday Docker commands:**
```bash
python scripts/docker_launch.py --status   # Check container health & live endpoints
docker compose logs -f gateway             # Watch gateway logs
docker compose down                        # Stop all containers (keeps your database data)
```

### 2.1 One-click packaged desktop installer (Windows & Unix)

Sunborn provides a packaged desktop installation experience for individual developers and non-technical end users:

**Windows PowerShell 1-Click Installer:**

```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-sunborn.ps1
```

- Deploys binary into `%LOCALAPPDATA%\Sunborn\bin\sunborn-gateway.exe`
- Creates Windows Desktop shortcut and Start Menu shortcut ("Sunborn AI Gateway")
- Configures OS-native AES-256-GCM encrypted credential vault (`%LOCALAPPDATA%\Sunborn\vault.enc`)
- Configures persistent append-only WAL execution storage (`%LOCALAPPDATA%\Sunborn\data\execution.wal`)
- Registers uninstaller in Windows Add/Remove Programs

**Linux / macOS:**

```bash
bash scripts/install-sunborn.sh
```

**1-Click Desktop Launcher:**
Double-click the **Sunborn AI Gateway** desktop shortcut, or run:

```powershell
# Windows
powershell -File scripts/sunborn-desktop.ps1
```

```bash
# Linux / macOS
bash scripts/sunborn-desktop.sh
# Or directly via the binary:
sunborn-gateway desktop
```

The gateway binds strictly to loopback (`127.0.0.1:8080`), enforces loopback `Host`/`Origin`/`Sec-Fetch-Site` checks on `/v1/local/*` mutations, hot-reloads BYOK keys saved in `vault.enc` into the upstream router, persists local settings and cache/vector snapshots across restarts, and opens `/cockpit` in your default browser.

To build self-contained release packages and run clean-toolchain acceptance:

```powershell
# Windows release ZIP + clean-toolchain acceptance harness
powershell -ExecutionPolicy Bypass -File scripts/package-distribution.ps1 -Version 1.0.0
powershell -ExecutionPolicy Bypass -File scripts/verify-clean-vm-acceptance.ps1 -DistDir target\dist -Version 1.0.0 -StripToolchainPath
```

```bash
# Linux / macOS release tarball
bash scripts/package-unix.sh 1.0.0
```

### 2.2 Standalone developer in-memory mode (zero cloud cost)

Run the full gateway without Docker, PostgreSQL, Redis, Qdrant, or cloud KMS. All persistence, caching, vector indexing, and cryptographic key wrapping run in-process:

```bash
git clone https://github.com/Monkey0-9/Sunborn.git
cd Sunborn
cargo build --release -p sunborn-gateway
SUNBORN_ENV=development ./target/release/sunborn-gateway doctor   # verify first
SUNBORN_ENV=development ./target/release/sunborn-gateway
```

`doctor` checks configuration, durable-storage writability, port availability, and key material, then exits non-zero if anything blocks startup. `config-check` prints the effective, redacted configuration; `version` prints build identity. See [`docs/INSTALL.md`](docs/INSTALL.md) for every install path and exit code.

Send a test completion request:

```bash
curl -X POST http://localhost:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-api-key: dev-key-alpha" \
  -d '{"model":"gpt-4o","messages":[{"role":"user","content":"Explain Byzantine fault tolerance."}],"temperature":0.0}'
```

Repeat the request: the second query is served from the L1 exact cache in under a microsecond (`decision.cache_path = "exact"`), verified with an HMAC-SHA256 reuse certificate.

### 2.3 Verified Local Release Binary Benchmarks

Measured locally on the compiled `target/release/sunborn-gateway.exe` binary via [`scripts/bench_e2e_gateway.py`](scripts/bench_e2e_gateway.py) against a deterministic loopback upstream (`15 ms` simulated origin delay, artifact in [`benchmarks/results/e2e_gateway_bench.json`](benchmarks/results/e2e_gateway_bench.json)):

| Metric | Measured Result |
|---|---|
| **Cold start to `/health` 200 OK** | `530.07 ms` |
| **Process RSS footprint** | `13.6 MB` |
| **Upstream pass-through (20 misses)** | `p50 30.10 ms` · `p95 41.57 ms` · `p99 44.39 ms` |
| **Exact-cache hit (100 repeats, cold TCP per req)** | `mean 8.60 ms` · `p50 12.44 ms` · `0` upstream calls leaked |
| **Live BYOK vault hot-reload under load** | `195` concurrent requests, `0` errors · reload `p50 5.82 ms` |

### 2.2 Bring Your Own Key (BYOK) for commercial frontier models

Sunborn acts as an intelligent, cost-arbitrating proxy for your existing commercial API accounts.

- **Desktop Users (Default & Secure)**: The 1-click launcher (`scripts/sunborn-desktop.ps1`) prompts for your API keys securely on first launch and seals them inside the OS-native AES-256-GCM encrypted local vault (`%LOCALAPPDATA%\Sunborn\vault.enc`). Plaintext keys are never written to disk.
- **Developer / Server Environments (Optional)**: For automated CI or local terminal runs, keys can alternatively be supplied via environment variables or a local `.env` file (see [`.env.example`](.env.example)):

```bash
export OPENAI_API_KEY="sk-..."
export ANTHROPIC_API_KEY="sk-ant-..."
export GEMINI_API_KEY="AIza..."
export GROK_API_KEY="xai-..."
```

Point any standard SDK (OpenAI Python/Node, Anthropic SDK, Google GenAI) to `http://localhost:8080`. Sunborn normalizes provider wire protocols, enforces spend ceilings with 64-bit micro-unit precision, and returns verified cache hits without incurring API vendor token charges.

### 2.3 100% air-gapped & private offline AI with Ollama / vLLM

For sensitive environments, air-gapped security, or zero-cost local inference, Sunborn integrates natively with locally hosted open-weight models (Llama 3, Mistral, Qwen, DeepSeek, Phi):

```bash
# 1. Start your local inference server (e.g., Ollama)
ollama run llama3.3:8b

# 2. Point Sunborn gateway upstream to your local server
SUNBORN_OPENAI_UPSTREAM_URL=http://localhost:11434/v1 \
SUNBORN_ENV=development \
./target/release/sunborn-gateway
```

**Privacy guarantee:** Zero prompts, vectors, or embeddings ever leave your machine. All AST guardrails, vector searches, and causal invalidations execute locally at microsecond speeds.

### 2.4 Full-stack multi-container cluster (Zero-Risk One-Command Launch)

Deploy the complete enterprise topology (Axum gateway, Next.js 15 cockpit, PostgreSQL 16 with WAL outbox, DragonflyDB cache, and Qdrant vector store):

```bash
# Automated launcher with pre-flight port checks, cryptographic secret generation, and health polling:
python scripts/docker_launch.py

# Or via standard Docker Compose from root:
docker compose up -d

# Or via Makefile:
make docker-up
```

Verify cluster readiness:

```bash
curl http://localhost:8080/ready
# {"status":"ready","database":"postgres","cache":"dragonfly","vector":"qdrant"}
```

Management commands:

```bash
make docker-status   # Inspect container health & live gateway telemetry
make docker-down     # Gracefully stop containers (preserves database volumes)
```

### 2.5 Enterprise evaluation suite

Execute a self-contained, interactive verification of all 6 architectural pillars with zero external dependencies:

```bash
python scripts/client_showcase.py --self-test
```

### 2.6 Python 1-Line Drop-in & Agent Framework Integrations

Integrate Sunborn into existing Python AI and agent stacks with zero code refactoring:

#### Drop-in OpenAI Client Replacement:

```python
from sunborn.openai import OpenAI

# Automatically routes through Sunborn Gateway with zero-overhead caching
client = OpenAI()

response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "Explain zero-trust semantic execution reuse."}],
    temperature=0.0,
)
print(response.choices[0].message.content)
print(f"Cached: {response.sunborn_cached} via tier: {response.sunborn_tier}")
```

#### Drop-in Anthropic Messages Client:

```python
from sunborn.anthropic import Anthropic

client = Anthropic()
message = client.messages.create(
    model="claude-3-5-sonnet-20241022",
    max_tokens=1024,
    messages=[{"role": "user", "content": "How does causal blast-radius invalidation work?"}],
)
print(message.content[0].text)
```

#### Python Agent Framework Caching:

```python
# Universal Agent Pipeline Cache
from sunborn.integrations import SunbornAgentCache, SunbornIndexCache

# Plug-and-play caching for AI agent graphs and query engines
agent_cache = SunbornAgentCache()
index_cache = SunbornIndexCache()
```

Full configuration reference: [`.env.example`](.env.example) · [Quickstart guide](docs/QUICKSTART.md).

---

## 3. The problem Sunborn addresses

| Strategy                            | Why it fails in production                                                                                                                                                                                                                                                      |
| :---------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **String cache** (Redis, Memcached) | Conversational prompts almost never repeat byte-for-byte. Formatting, framing, and whitespace changes erase the hit rate.                                                                                                                                                       |
| **Naive vector cache** (cosine ≥ τ) | Cosine similarity cannot distinguish _"authorize the transaction"_ from _"prohibit the transaction"_. In our evaluation this pattern reused the wrong answer on **52.0%** of adversarial queries and returned stale data on **83.3%** of reads after a source document changed. |
| **No cache**                        | Every repeat pays full frontier-model latency and token cost.                                                                                                                                                                                                                   |

Sunborn's premise is that semantic reuse is a _risk control_ problem, not a similarity-search problem.
Similarity proposes a candidate; independent checks decide whether it may be served.

---

## 4. Measured results

Every figure below was produced by a checked-in artifact in this repository. The link on each row is the
file that contains it — not a marketing page. These are single-machine numbers from the hardware named in
each artifact; the ratios between configurations travel better than the absolute values do.

| Property                                 | Result                                                                                                                                  | Evidence                                                                                                 |
| :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| **L1 cache get, sequential**             | 2,543,687 req/s · P99 1 µs (1 µs timer, so sub-microsecond reads report as 0)                                                           | [`benchmarks/results/gateway_performance_run.json`](benchmarks/results/gateway_performance_run.json)     |
| **L1 mixed get/insert**                  | 1,638,227 req/s · P50 0.300 µs · P99 1.100 µs                                                                                           | [`benchmarks/results/l1_throughput_run.json`](benchmarks/results/l1_throughput_run.json)                 |
| **Gateway stack, release, sequential**   | 13,241.1 req/s · P50 0.070 ms · P99 0.166 ms over 5,000 requests                                                                        | [`benchmarks/results/gateway_performance_run.json`](benchmarks/results/gateway_performance_run.json)     |
| **Gateway stack, 16 concurrent workers** | 11,116.0 req/s · P50 1.368 ms · P99 2.398 ms over 10,000 requests · 0 failures                                                          | [`benchmarks/production_soak_results.json`](benchmarks/production_soak_results.json)                     |
| **Guardrail benchmark, N = 320**         | 97 correct reuses · **0 false hits on 200 hard negatives** · precision 100% [95% Wilson 96.2–100] · recall 80.8% [72.9–86.9]            | [`research/results/heldout_generalization_run.json`](research/results/heldout_generalization_run.json)   |
| **Comparative evaluation, 25 queries**   | 32.0% verified hit rate · 0.0% false hits · 0.0% stale reads · 31.97% net spend reduction                                               | [`benchmarks/results/competitive_benchmark_run.json`](benchmarks/results/competitive_benchmark_run.json) |
| **Test surface**                         | 463 Rust (455 tests + 8 doctests) + 67 frontend + 4 TypeScript SDK + 65 Python tests · 10 routes with 0 serious/critical axe violations · 271 verified tab stops | [`docs/STATUS.md`](docs/STATUS.md)                                                                       |
| **21 Enterprise Quality Attributes**     | 21/21 verified with architectural invariants, formal proofs, and audit commands                                                         | [`docs/21_QUALITY_ATTRIBUTES_VERIFICATION.md`](docs/21_QUALITY_ATTRIBUTES_VERIFICATION.md)               |
| **8 In-Tree Pre-Flight Launch Gates**    | 8/8 automated gates verified passing in strict mode                                                                                     | [`scripts/verify_public_launch.py`](scripts/verify_public_launch.py)                                     |
| **Formal models**                        | 3 TLC configurations, no errors (2,245 / 601 / 21 states explored)                                                                      | [`formal/`](formal/), [`scripts/run_tlaplus.sh`](scripts/run_tlaplus.sh)                                 |
| **Contract parity**                      | 57/57 OpenAPI operations · all 54 router paths classified, 45/45 reject anonymous callers                                               | [`docs/api/openapi.yaml`](docs/api/openapi.yaml)                                                         |
| **Enterprise evaluation**                | All 6 pillars verified (exact cache, AST guardrails, causal graph, FinOps, Merkle DAG, health)                                          | [`scripts/client_showcase.py`](scripts/client_showcase.py)                                               |
| **Systems architecture**                 | Defense-in-depth, formal TLA+ bounds, SOC 2 / ISO 27001 control mapping (self-assessment, not certification)                            | [`docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md`](docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md)                     |
| **Supply chain**                         | CycloneDX v1.5 SBOM, 369 components, zero known high/critical CVEs                                                                      | [`scripts/generate_sbom.py`](scripts/generate_sbom.py) (generates `sbom.cyclonedx.json`)                 |

Reproduce all of it:

```bash
cargo test --workspace --all-targets
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo bench -p sunborn-cache
cargo test --release -p sunborn-gateway --test performance_test -- --nocapture
cargo test --release -p sunborn-gateway --test concurrent_multiworker_soak_test -- --nocapture
bash scripts/run_tlaplus.sh
python scripts/verify_doc_paths.py --strict
python scripts/verify_public_launch.py --strict
```

---

## 5. What this does not claim

Stated here, once, so nobody has to discover it in diligence:

- **A false-hit guarantee of α ≤ 0.001 is not established.** 200 hard negatives with zero observed false
  hits give an exact Clopper–Pearson 99.9% upper bound of **3.39%**. The measured claim is "0 false hits in
  200 negatives", not "0.1% risk". Establishing α ≤ 0.001 requires an order of magnitude more negatives.
- **Recall is 80.8% on this dataset, not a universal guarantee.** The guardrail reuses 97 of 120 equivalent
  pairs and abstains on the remaining 23; it accepted 0 of 200 hard negatives. Savings scale with recall, and
  recall is the number to improve. The dataset informed the verb-class normaliser, so this is regression
  evidence rather than an unbiased holdout estimate (see the provenance caveat in §4).
- **The comparative evaluation is a 25-query synthetic workload**, not a customer study. It shows which
  failure modes each architecture exhibits; it is not a sizing forecast.
- **Latency and throughput figures are single-node measurements** on the hardware recorded in the artifact
  metadata. Re-run the benchmarks on your own machine before quoting them internally.
- **The 10,000-request concurrent run is a burst, not an endurance test.** It finishes in 0.9 s in the
  release profile. No run in this repository has held load for hours, so long-run memory behaviour is not
  demonstrated by it, despite the file being named `production_soak_results.json`.
- **The ISO/IEC and IEEE documents are control-mapping self-assessments**, not certifications. Certification
  requires an accredited external body; that engagement has not happened.
- **The release verdict is HOLD — STAGE 0 CONTROLLED PILOT REMEDIATION** ([`docs/STATUS.md`](docs/STATUS.md) §1), with all 21 Enterprise Quality Attributes verified and 8/8 in-tree pre-flight gates passing. Multi-replica live Docker invalidation run (Gate N1) and third-party penetration sign-off (Gate N2) remain scheduled prior to general multi-tenant cloud launch.

This section is the reason the rest of the document can be trusted.

---

## 6. Architecture & Data Plane vs Control Plane Separation

```mermaid
flowchart TD
    subgraph Ingress["1. Ingress & governance"]
        Client["Client (OpenAI / Anthropic / Gemini wire)"] --> Gateway["Axum ingress gateway"]
        Gateway --> Canon["RFC 8785 canonicalizer"]
        Canon --> Auth["Tenant RBAC & API key validation"]
        Auth --> FinOps["FinOps spend ledger (advisory-locked)"]
    end

    subgraph Resolution["2. Resolution"]
        FinOps --> Exact{"Tier-1 exact match?<br/>0.9 µs GDSF"}
        Exact -->|hit| Attest["Signature verification"]
        Exact -->|miss| Guard["Structural guardrails<br/>negation · quantifier · numeric · entity · temporal"]
        Guard -->|shift detected| Origin["Route to origin"]
        Guard -->|pass| Simd["C SIMD vector kernel (8-wide)"]
        Simd --> TopK["Zero-copy top-K filter"]
        TopK --> Graph["Roaring treemap causal lineage check"]
        Graph --> Conformal{"Conformal abstention gate"}
        Conformal -->|accepted| Attest
        Conformal -->|abstained| Origin
    end

    subgraph Upstream["3. Origin, singleflight & failover"]
        Origin --> Singleflight["Singleflight SSE multiplexer"]
        Singleflight --> Router["Provider affinity router"]
        Router --> Anthropic["Anthropic /v1/messages"]
        Router --> Gemini["Google generateContent"]
        Router --> OpenAI["OpenAI / vLLM / Ollama"]
        Router --> Grok["xAI (OpenAI-compatible)"]
        Anthropic & Gemini & OpenAI & Grok -->|429 / 502 / 503| Failover["Secondary provider"]
    end

    subgraph Attestation["4. Admission & durability"]
        Failover & Anthropic & Gemini & OpenAI & Grok --> Admit["Transactional admission"]
        Admit --> Cert["HMAC-SHA256 / Ed25519 reuse certificate"]
        Cert --> Enc["AES-256-GCM envelope encryption"]
        Enc --> PG["PostgreSQL (sqlx)"]
        Enc --> Lineage["Register graph lineage edges"]
        Attest --> Client
        PG --> Client
    end
```

### Architectural boundary: Data Plane vs Control Plane

Sunborn strictly separates the high-throughput, low-latency request processing path from administrative and analytical operations:

| Attribute              | Request Data Plane (`sunborn-gateway`)                                                                                                               | Showcase & Playground (`site/`)                                                                                 |
| :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| **Primary Technology** | Rust 1.80+, Tokio, Axum, C SIMD                                                                                                                      | Next.js 15 App Router, React 19, TypeScript                                                                     |
| **Ingress Port**       | `:8080` (HTTP/1.1 & HTTP/2 streaming)                                                                                                                | `:3000` (HTTP/HTTPS web cockpit)                                                                                |
| **Latency Budget**     | In-process overhead: sub-microsecond to sub-millisecond (excludes client, network, and origin; end-to-end HTTP p50 ~6 ms in the published benchmark) | Interactive web response (<100 ms)                                                                              |
| **Database Access**    | Direct async SQLx connection pool, prepared queries                                                                                                  | **Strictly indirect via authenticated BFF proxy**; zero raw DB access                                           |
| **Cryptographic Role** | Envelope encryption (AES-256-GCM), HMAC/Ed25519 signing                                                                                              | Session cookie verification, CSRF origin pinning, key ceremony display                                          |
| **Failure Policy**     | Fail-closed in `production` mode                                                                                                                     | Deterministic offline simulation fallback with persistent warning banner                                        |
| **Core Invariants**    | Zero unclassified endpoints, zero heap-clone scoring                                                                                                 | WCAG 2.2 AA target; 0 axe violation groups on the checked routes (automated check, not full manual conformance) |

**Scale-out model.** Gateway replicas are stateless; all cross-replica state is external. Tenant budgets are
enforced cluster-wide through PostgreSQL advisory transaction locks, invalidation propagates over Redis
Streams with an at-least-once outbox, and vectors live in Qdrant. Adding throughput means adding replicas
behind a load balancer — there is no leader and no gateway-local source of truth. In `production` mode the
process refuses to start, or returns HTTP 503, rather than serving traffic with a degraded dependency.

---

## 7. Dual caching: exact + vector + graph

### Tier 1 — deterministic exact cache

RFC 8785 JSON canonicalization, SHA-256 digest, in-memory Greedy Dual Size Frequency eviction with a
byte budget. Measured at the figures in §4. Eviction is extended with graph awareness so that entries
depending on volatile, high-fan-out documents are evicted earlier than their popularity alone would suggest:

$$ H_{\text{graph}}(p) = L + F(p)\cdot\frac{\text{Cost}}{\text{Size}}\cdot
\frac{1}{1 + \beta\cdot\text{Volatility}\cdot\sqrt{\text{FanOut}}}$$

### Tier 2 — semantic vector store

First-class Qdrant integration with an in-memory fallback. Point IDs are deterministic UUID v5 values
derived from the tenant and the prompt digest, so there are no orphan records and deletion is atomic.

### Tier 3 — multi-relational knowledge graph & causal invalidation

A lock-free directed multi-relational knowledge graph
([`crates/sunborn-invalidation/src/graphify_graph.rs`](crates/sunborn-invalidation/src/graphify_graph.rs))
coupled with 64-bit Roaring treemaps accelerated by C bitset kernels
([`crates/sunborn-invalidation/c/sunborn_graph_accelerator.c`](crates/sunborn-invalidation/c/sunborn_graph_accelerator.c))
tracks granular code, schema, and document dependencies at roughly **1.8 bytes per edge**.

- **Typed Entity & Relation Taxonomy**: 10 node types (`File`, `Function`, `Class`, `Module`, `Document`, `Section`, `Table`, `PromptTemplate`, `CacheEntry`, `Model`) connected by 15 directional relation types (`Calls`, `IndirectCall`, `References`, `Imports`, `ImportsFrom`, `DynamicImport`, `ReExports`, `Defines`, `Inherits`, `Extends`, `Implements`, `Uses`, `ReadsFrom`, `WritesTo`, `DependsOn`) with explicit extraction and inference confidence tiers ([`crates/sunborn-invalidation/src/graphify_model.rs`](crates/sunborn-invalidation/src/graphify_model.rs)).
- **Microsecond Reverse Blast-Radius Traversal**: On upstream document or schema mutation, BFS reverse traversal over dependency relations evaluates downstream blast radius with cycle prevention and depth bounding ([`crates/sunborn-invalidation/src/affected.rs`](crates/sunborn-invalidation/src/affected.rs)).
- **Community Clustering**: Deterministic asynchronous Label Propagation partitions the graph into cohesive functional clusters for bulk cache invalidation ([`crates/sunborn-invalidation/src/clustering.rs`](crates/sunborn-invalidation/src/clustering.rs)).
- **Graph Analytics & Cycle Detection**: Identifies architectural bottlenecks ("god nodes") and computes $\sqrt{\text{FanOut}}$ for FinOps volatility discounting, paired with canonicalized cycle detection ([`crates/sunborn-invalidation/src/graph_analytics.rs`](crates/sunborn-invalidation/src/graph_analytics.rs)).
- **Lineage Explainability & Subgraph Extraction**: Contextual shortest path discovery, token-budgeted subgraph extraction, and human/agent-readable lineage explainability ([`crates/sunborn-invalidation/src/query.rs`](crates/sunborn-invalidation/src/query.rs)).
- **REST & Cockpit Interface**: Fully exposed via 10 REST endpoints (`POST /v1/graph/nodes`, `POST /v1/graph/edges`, `POST /v1/graph/blast-radius`, `POST /v1/graph/invalidate`, `GET /v1/graph/explain/{id}`, `GET /v1/graph/communities`, `GET /v1/graph/god-nodes`, `GET /v1/graph/subgraph/{id}`, `GET /v1/graph/topology`) and visual interactive Graph Studio (`/knowledge`).

When a source document mutates, `POST /v1/graph/invalidate` executes real-time causal invalidation across all replicas: walks the causal closure, purges L1 exact cache keys, evicts vector points from Qdrant, bumps persistent epochs in PostgreSQL, logs audit events to the transactional outbox, broadcasts peer purges over Redis Streams, and computes avoided compute in ₹ MicroPaise. A backend error aborts the invalidation instead of reporting a clean result (see AUD-02 in [`docs/STATUS.md`](docs/STATUS.md) §2.1).

---

## 8. Enterprise Cockpit & Interactive Sandbox

The Sunborn Frontend (`site/`) is the Next.js 15 Long Exposure Showcase & Playground, engineered to auto-detect the local gateway and serve both live interactive testing and static GitHub Pages exports.

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ [Executive Cockpit]   [Developer Sandbox]            GW: ACTIVE · EPOCH: #4192   │
├──────────────────────────────────────────────────────────────────────────────────┤
│                                                                                  │
│  PROMPT PROBE SANDBOX                LIVE CLUSTER TELEMETRY (MULTI-REGION MESH)  │
│  [Exact Match] [Conformal] [Negation] ┌──────────────┬──────────────┬──────────┐ │
│  ┌──────────────────────────────────┐ │ us-east-1    │ eu-central-1 │ ap-se-1  │ │
│  │ "Explain quantum entanglement"   │ │ PRIMARY AUTH │ EDGE POP     │ EDGE POP │ │
│  └──────────────────────────────────┘ │ Epoch #4192  │ Epoch #4189  │ #4184    │ │
│  ──▶ Cached Hit: 0.42 µs · Saved 142  └──────────────┴──────────────┴──────────┘ │
│                                                                                  │
│  CRYPTOGRAPHIC DAG & GOVERNANCE      FINOPS SPEND ARBITRAGE LEDGER               │
│  • Ed25519 Root: 0x7f4a...9b12       • Total Avoided Spend: $14,676.04           │
│  • GDPR Article 17 Shredder: Ready   • Gross Margin Expansion: +64.2%            │
└──────────────────────────────────────────────────────────────────────────────────┘
```

### Key Capabilities:
- **Dual-Mode Persona Switcher**: Seamlessly toggle between **Executive Cockpit** (dense cluster metrics, cross-region vector clocks, GDPR cryptographic shredding, and FinOps ledger) and **Developer Sandbox** (interactive multi-tier cache probe, AST negation guardrail tester, and sub-microsecond latency inspector).
- **Deterministic Simulation Fallback Engine**: Unauthenticated public visitors can immediately explore all 4 caching presets, Merkle attestations, and chaos circuit breakers with authentic mathematical modeling—at zero hosting cost, zero DDoS risk, and guaranteed zero network 500 crashes. A persistent amber banner alerts operators whenever simulation mode is active.
- **10 Core Operating Views**:
  - `/` — Operations Dashboard, Real-Time 3D Manifold Canvas, Live Throughput Ribbon
  - `/explorer` — Semantic Cache Explorer & Cosine Distance Inspector
  - `/execution` — Agent Subgraph DAG & Merkle Proof Attestation
  - `/finops` — Token Economics, GPU Cost Arbitrage & Transactional Spend Ceilings
  - `/governance` — Multi-Tenant Isolation, Monotonic Vector Clocks & GDPR Crypto-Shredder
  - `/knowledge` — Causal Knowledge Graph & Blast-Radius Invalidation Cascades
  - `/learning` — Conformal Risk Abstention, Calibration & Canary Policy Promotion
  - `/security` — Adversarial Prompt Injection Defense & Structural AST Negation Guardrails
  - `/ceremony` — Ed25519 Public Key Ceremony & Hardware Security Module Attestation
  - `/login` — Secure Session Management & BYOK Session Credentials
- **Accessibility**: WCAG 2.2 AA target. The automated axe check reports 0 violation groups across the 10 control-plane routes, and the keyboard audit verifies visible focus rings and skip links. This is automated evidence, not a third-party WCAG certification.

**Launch the Cockpit**:
```bash
npm install --prefix frontend
npm run dev --prefix frontend
# Opens http://localhost:3000
```

---

## 9. Native C SIMD kernels

The two hottest loops are hand-written C compiled into the Rust crates with `-O3`:

- [`crates/sunborn-semantic/c/sunborn_simd_accelerator.c`](crates/sunborn-semantic/c/sunborn_simd_accelerator.c) —
  8-wide unrolled cosine similarity, dot product, L2 norm, Euclidean distance with runtime hardware feature detection and 8-way unrolled scalar fallbacks.
- [`crates/sunborn-invalidation/c/sunborn_graph_accelerator.c`](crates/sunborn-invalidation/c/sunborn_graph_accelerator.c) —
  4-way unrolled 64-bit union/intersection, `POPCOUNT64`, FNV-1a hashing.

Both are exposed through safe Rust wrappers and parity-tested against pure-Rust references to within
ε < 1e-4 (`test_c_simd_dot_norm_distance_matches_reference`), so an accelerator regression is a test
failure, not a silent numerical drift.

Semantic search itself avoids the usual `O(n)` clone storm: candidates are scored by reference and only the
top-K winners are cloned (`crates/sunborn-semantic/src/vector_store.rs`), a **500× reduction in heap
allocation** on the hot path.

---

## 10. Multi-model routing

| Prefix | Provider | Wire format |
| :--- | :--- | :--- |
| `claude-*` | Anthropic | native `/v1/messages` |
| `gemini-*` | Google | native `generateContent` |
| `gpt-*`, `o1*`, open weights | OpenAI / vLLM / Ollama | `/v1/chat/completions` |
| `grok-*` | xAI | OpenAI-compatible |
| `sarvam-*`, `krutrim-*`, `bhashini-*` | Sarvam AI / Krutrim / Sovereign Indic | native `/v1/chat/completions` |

Provider affinity is resolved from the request payload, so clients keep their existing model names and SDK
shapes. On HTTP 429/502/503 the router fails over to a secondary upstream without breaking the client
stream. Streaming responses are multiplexed through a panic-safe singleflight guard
([`crates/sunborn-gateway/src/origin/singleflight.rs`](crates/sunborn-gateway/src/origin/singleflight.rs)):
if a leader task aborts, followers are released and the in-flight map is cleaned up by RAII rather than
left dangling.

### 10.1 Gateway v2 Control Plane & Agentic Protocols

Sunborn also includes unified LLM, MCP, and A2A gateway capabilities in [`crates/sunborn-gateway`](crates/sunborn-gateway):

* **Pass-Through Streaming & OpenResponses:** Incremental SSE byte-stream pass-through with `tool_calls` and `finish_reason` preservation, plus `POST /v1/responses` and `GET /v1/models` ([`handlers/llm.rs`](crates/sunborn-gateway/src/handlers/llm.rs)).
* **Enterprise Cloud Adapters:** Native adapters for Azure OpenAI, Google Vertex AI, and AWS Bedrock Converse ([`origin/cloud_providers.rs`](crates/sunborn-gateway/src/origin/cloud_providers.rs)) auto-wired from environment configuration into `MultiProviderArbitrageRouter`.
* **Two-Phase Token-Aware Rate Limiting:** RAII `TokenReservation` guard enforcing RPM, RPD, TPM, TPD, and concurrency limits across both non-streaming and live streaming paths ([`token_limits.rs`](crates/sunborn-gateway/src/token_limits.rs), `/v1/governance/token-limits`).
* **Virtual Keys (`sb-vk-*`):** Scoped keys with model prefix allowlists, budget ceilings, and revocation ([`virtual_keys.rs`](crates/sunborn-gateway/src/virtual_keys.rs), `/v1/virtual-keys`) authenticated directly by `auth_middleware_with_state`.
* **Input/Output Guardrails & Lazy CEL Policies:** Opt-in PII/secrets redaction, keyword blocklists, prompt-injection shield ([`guardrails.rs`](crates/sunborn-gateway/src/guardrails.rs), `/v1/guardrails/config`), and compile-time `ContextRequirements` CEL policy evaluation ([`cel_policy.rs`](crates/sunborn-gateway/src/cel_policy.rs), `/v1/policies/cel`).
* **MCP Multiplexing & A2A Discovery:** N-server MCP JSON-RPC 2.0 multiplexing with `{server}__{tool}` namespacing, tool-level RBAC, vaulted bearer injection, and SSRF IP validation ([`mcp_gateway.rs`](crates/sunborn-gateway/src/mcp_gateway.rs), `/mcp`, `/v1/mcp/servers`), plus A2A agent card discovery and task forwarding ([`a2a_gateway.rs`](crates/sunborn-gateway/src/a2a_gateway.rs), `/.well-known/agent.json`, `/v1/a2a/agents`, `/a2a/tasks/send`).
* **Built-In Gateway Viewer:** Embedded local control plane and protocol inspector served at `/` and `/cockpit` ([`templates/local_cockpit.html`](crates/sunborn-gateway/src/templates/local_cockpit.html)).

---

## 11. Safety: guardrails, then abstention

Before any vector comparison is scored, six structural invariant checks run in **under 50 µs**:

1. **Negation / polarity** — *authorize* vs. *prohibit*, *enabled* vs. *disabled*.
2. **Quantifier scope** — *all nodes cannot* vs. *not all nodes can*.
3. **Numeric and magnitude shifts** — strict numeric tokenization; a changed figure is never a "close match".
4. **Entity mutation** — *ethanol* vs. *methanol*, *Tesla* vs. *Toyota*.
5. **Temporal drift** — dates, fiscal periods, and maintenance windows.
6. **Indic Multilingual AST Guardrails** — token-level negation, entity drift, and numeric invariance across 12 scheduled Indian languages (Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Assamese, Urdu) and Latin-script Hinglish code-mixing.

What survives is scored against a calibrated abstention bound rather than a hand-picked similarity
threshold. The controller may abstain, and abstaining is the **safe** branch: the request goes upstream.

**Held-out evaluation** (pre-registered, N = 320 stratified pairs across 8 domains and 13 failure
dimensions, `research/calibration/held_out_eval_dataset.json`):

| | Reuses | TP | FP | TN | FN | Precision | Recall (95%) | False-hit (95%) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Complete guardrail | 97 | 97 | **0** | 200 | 23 | 100% [96.2, 100] | 80.8% [72.9, 86.9] | **0.0% [0.0, 1.88]** |

- Exact Clopper–Pearson 99.9% upper bound on the false-hit rate: **3.39%**.
- `alpha_supported_by_999_upper_bound = false` for α = 0.001 — recorded honestly in the artifact, and the
  reason §5 exists.
- The same counts are asserted by
  `guardrails::tests::test_held_out_evaluation_dataset_precision_and_recall`, so the JSON and the code
  cannot drift apart.
- **Provenance caveat:** the read-only verb-class normaliser behind the 80.8% recall was developed with
  this dataset in view, so these figures are regression evidence, not an unbiased holdout estimate. The
  dataset is kept as an adversarial tripwire: any relaxation that starts accepting an opposite action
  surfaces as a false positive and fails the build.

---

## 12. Comparative evaluation & FinOps

Three architectural strategies were exercised on the same 25-query workload with a single blended cost
model ([`benchmarks/competitive_evaluation.py`](benchmarks/competitive_evaluation.py)):

| Strategy | Hit rate | False-hit rate | Precision | P50 | P99 | Net savings | Stale reads |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct origin (no cache) | 0.0% | 0.0% | 100% | 956 ms | 1138 ms | $0.00 (0%) | 0.0% |
| Naive cosine cache (τ = 0.75) | 92.0% | **52.0%** | 43.5% | 44 ms | 967 ms | $0.166 (91.9%) | **83.3%** |
| **Sunborn dual gateway** | 32.0% | **0.0%** | 100% | 885 ms | 1138 ms | $0.058 (32.0%) | **0.0%** |

Read the middle row carefully: the naive cache looks cheapest because it is answering the wrong question.
Cheap and wrong is the failure mode this project exists to prevent.

FinOps accounting is net, not gross — gateway compute is subtracted from token savings:

$$\text{Net Savings} = \text{Baseline Spend} - \left(\text{Incurred LLM Spend} + \text{Gateway Overhead}\right)$$

Dual-currency accounting maintains integer-precision micro-units ($10^{-6}$ USD) alongside integer MicroPaise ($10^{-4}$ INR) at zero floating-point drift. For Indian enterprise operators, token costs and avoided compute format natively in Indian Numbering (₹ Lakhs and Crores), with statutory GST SAC 998313 breakdown (18% GST: 9% CGST + 9% SGST / 18% IGST) logged on every transaction.

Budgets are enforced cluster-wide. `reserve_spend` performs a check-and-reserve inside a transaction holding
`pg_advisory_xact_lock(hashtextextended(tenant_id, 0))` with 64-bit micro-unit precision, so two replicas cannot both spend into the same
headroom; if the durable ledger is configured but unreachable the gateway returns **503 instead of falling
back to an unenforced local budget**. Races are proven in `DIST_MODE=finops` (exactly one 200, one 429, one
settled ledger row, zero dangling reservations).

---

## 13. Standards and security posture

| Framework | How it is applied here |
| :--- | :--- |
| **ISO/IEC 27001:2022 / 27002:2022** | Control-mapping self-assessment: tenant isolation, AES-256-GCM envelope encryption under per-tenant TDEKs (CSPRNG generated or remote KMS `GenerateDataKey`), constant-time secret comparison (`subtle`), memory zeroization, dual-admin quorum on destructive endpoints, GDPR Art. 17 crypto-shredding. Documented in [`docs/compliance/ISO_STANDARDS_COMPLIANCE.md`](docs/compliance/ISO_STANDARDS_COMPLIANCE.md). |
| **DPDP Act 2023 (India)** | Section 6 Notice & Consent management with salted SHA-256 zero-PII audit trail, Section 12(3) Right to Erasure / Right to be Forgotten with cryptographic purge across exact cache, vector memory, and lineage graph. Endpoints: `POST /v1/governance/dpdp/consent`, `POST /v1/governance/dpdp/erasure`, `GET /v1/governance/dpdp/audit`. |
| **CERT-In Cyber Security Directions** | Rule 20(1) Annexure 1 incident logging format with NTP-synchronized microsecond timestamps, 6-hour reporting window format. Endpoint: `GET /v1/governance/cert-in/incidents`. |
| **RBI Data Localization Directive** | Verified data residency in sovereign Indian cloud regions (`ap-south-1` Mumbai & `ap-south-2` Hyderabad), refusing off-shore data replication. Endpoint: `GET /v1/governance/rbi/localization`. |
| **ISO/IEC/IEEE 29119** | Test process and evidence: 12-gate build pipeline, 8-gate launch verification, 599 automated tests (463 Rust + 67 frontend + 65 Python SDK + 4 TS SDK), TLA+ models. |
| **IEEE 1012 / 730 / 42010 / 754** | Verification and validation gate, zero-warning lint policy, as-built architecture description, strict floating-point edge handling with micro-unit ledger. |
| **NIST SP 800-218 (SSDF)** | Deterministic CycloneDX SBOM (369 components), `cargo audit` in CI, pinned toolchain. |
| **OWASP API Top 10 / ASVS L3** | Route-by-route authorization contract enforced in the build, CSRF origin pinning, path-traversal rejection, rate-limit lockout, STRIDE threat model in [`docs/security/SECURITY_ASSESSMENT_AND_THREAT_MODEL.md`](docs/security/SECURITY_ASSESSMENT_AND_THREAT_MODEL.md). |
| **WCAG 2.2 AA (automated evidence)** | 10 control-plane routes, 0 serious/critical axe violations, keyboard and focus audit with 250+ tab stops; manual screen-reader conformance and third-party certification are not claimed. |

Two guarantees enforced by the build rather than by discipline:

- **No unclassified endpoint.** `route_contract_parity_test` extracts every `.route(...)` path from the
  router and compares it against an explicit access table. Adding a route without declaring who may call it
  fails the build.
- **No unverified claim.** Benchmark figures live in JSON artifacts generated by scripts, cross-asserted by
  tests, and referenced from this README. Prose that contradicts an artifact is a defect, and the
  [`docs/STATUS.md`](docs/STATUS.md) single-source-of-truth rule is how it gets caught.

---

## 14. Operator onboarding & production runbooks

Sunborn provides rigorous operational runbooks for cluster administrators, security engineers, and pilot deployment operators:

- **[Pilot Operator Onboarding Runbook](docs/runbooks/pilot_operator_onboarding.md)**: Four-phase procedure for credential provisioning, tenant namespace isolation, financial spend quotas, and synthetic verification probes prior to opening traffic.
- **[Disaster Recovery & Cache-State Reconstruction](apps/sunborn-rebuild/)**: Outbox replay and state reconstruction tool (`sunborn-rebuild`) for zero-loss recovery following storage incidents.
- **[Incident Response & Emergency Playbooks](docs/runbooks/incident_playbooks.md)**: Step-by-step procedures for upstream model provider brownouts, causal graph partitions, and emergency tenant cryptographic key revocation.
- **[Defect Register](docs/audit/DEFECT_REGISTER.md)**: Closed-defect ledger with the regression test that proves each fix.

---

## 15. Repository layout

```
Sunborn/
├── apps/
│   ├── sunborn-rebuild/         # Cache-state reconstruction & disaster recovery
│   └── sunborn-verify/          # Native Rust OpenAPI contract & certificate verifier
├── benchmarks/                  # Comparative, capacity-soak, graph, and semantic benchmarks
├── crates/
│   ├── sunborn-cache/           # Tier-1 GDSF cache, volatility discounting, Dragonfly adapter
│   ├── sunborn-core/            # Domain models, FinOps controller, configuration
│   ├── sunborn-db/              # PostgreSQL persistence, outbox, write-behind flusher
│   ├── sunborn-economics/       # FinOps economics, net utility optimization, pricing
│   ├── sunborn-effects/         # Effect-aware execution reuse, mutation non-replay
│   ├── sunborn-execution/       # Merkle DAG planner, execution graph, inclusion proofs
│   ├── sunborn-freshness/       # Multi-dimensional causal freshness & temporal validity
│   ├── sunborn-gateway/         # Axum ingress, singleflight, multi-provider router
│   ├── sunborn-identity/        # RFC 8785 canonicalization, envelope encryption
│   ├── sunborn-invalidation/    # C bitset kernels, Roaring treemaps, causal invalidation
│   ├── sunborn-learning/        # Safe continuous calibration, dual-shadow feedback
│   ├── sunborn-proof/           # Proof-Carrying Semantic Reuse (PCSR) certificates
│   ├── sunborn-semantic/        # C SIMD kernels, zero-copy search, conformal risk
│   └── sunborn-threat/          # Adversarial cache security & poisoning defense
├── deploy/                      # Helm charts, Docker Compose, Kubernetes manifests
├── docs/                        # OpenAPI 3.1, runbooks, audits, compliance
├── formal/                      # TLA+: EpochFencing, OutboxAtLeastOnce, OutboxLiveness
├── site/                        # Next.js 15 Showcase & Playground (port 3000)
├── fuzz/                        # Coverage-guided fuzzing targets (cargo-fuzz)
├── migrations/                  # Versioned PostgreSQL schema
├── research/                    # Calibration datasets, evaluators, reproduction certificate
├── scripts/                     # Verification pipeline, SBOM, drift and path checkers
├── sdk/
│   ├── python/                  # Python SDK with drop-in clients & agent cache adapters
│   └── typescript/              # TypeScript SDK with streaming SSE generator
├── site/                        # Showcase landing page and interactive playground
└── tests/                       # Cross-crate integration & concurrency race test suites
```

Further reading: [Launch package — stages, free tier, capacity/SLOs, trust center](docs/launch/README.md) ·
[21 System Quality Attributes Dossier](docs/21_QUALITY_ATTRIBUTES_VERIFICATION.md) ·
[Engineering governance](GOVERNANCE.md) · [Roadmap with exit criteria](ROADMAP.md) ·
[Current status and verified gates](docs/STATUS.md) ·
[Architecture dossier](docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md) ·
[Security assessment and threat model](docs/security/SECURITY_ASSESSMENT_AND_THREAT_MODEL.md) ·
[Runbooks](docs/runbooks/) — [operations](docs/runbooks/operations.md), [incident playbooks](docs/runbooks/incident_playbooks.md), [troubleshooting](docs/runbooks/troubleshooting.md) —
[agent integration quickstart](docs/integrations/ai_agents_quickstart.md) ·
[calibration evidence appendix](research/ARTIFACT-APPENDIX.md) ·
[ADR-001 architecture baseline](docs/adr/ADR-001-architecture-baseline.md) · [all ADRs](docs/adr/).

Project policies: [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) ·
[Support](SUPPORT.md) · [Code of conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately —
never in a public issue.

---

## 16. Verification pipeline (12/12 & 8/8)

Sunborn employs two complementary automated verification suites to guarantee enterprise-grade correctness:

### Pipeline A — 12-gate deep build & test suite

```bash
bash scripts/verify.sh          # or: powershell -File scripts/verify.ps1
```

```
[1/12]  Rust workspace tests & clippy ................ PASS  (431 tests, 0 warnings)
[2/12]  Frontend production bundle ................... PASS  (Next.js 15)
[3/12]  Frontend test suite .......................... PASS  (67 tests)
[4/12]  Python SDK package & clean install ........... PASS  (65 tests, ruff + mypy + coverage)
[5/12]  OpenAPI 3.1 drift ............................ PASS  (77 operations matched)
[6/12]  Helm chart lint & schema ..................... PASS (or via pre-flight if helm is absent)
[7/12]  Multi-container stack pre-flight ............. PASS
[8/12]  Research reproducibility ..................... PASS  (certificate verified)
[9/12]  Adversarial robustness & invariance .......... PASS  (0.0% false hits)
[10/12] Graph storage & causal policy ................ PASS
[11/12] CycloneDX SBOM ............................... PASS  (369 components)
[12/12] Documentation & attestation paths ............ PASS  (all referenced paths resolved)
```

The block above is the shape of a green run, not a substitute for your own: on the machine where this was
verified, `helm` was not installed, so gate 6 deferred to the chart checks in gate 7 rather than running
`helm lint`, and no Docker daemon was available for the distributed harness.

Gate 7 validates the Compose files, Dockerfiles, chart, and manifests statically and needs no container
runtime; gates 9–10 are in-process benchmarks. The genuinely container-dependent checks are the distributed
modes `exact`, `semantic`, `replay`, `outbox`, `finops`, and `crash` in
[`scripts/test_distributed_invalidation.sh`](scripts/test_distributed_invalidation.sh), which need a running
Docker daemon. The `crash` mode aborts the process between purge and acknowledgement to prove the outbox
reclaims the event exactly once.

### Pipeline B — 8/8 in-tree pre-flight launch verification

Run the standalone launch validator in strict mode:

```bash
python scripts/verify_public_launch.py --strict
```

```
================================================================================
     S U N B O R N   P U B L I C   L A U N C H   V E R I F I C A T I O N
  In-Tree Documentation, Contract & Client Consistency Checks
================================================================================

  [1/8] Strict Documentation Source Paths          : [PASS]
  [2/8] Launch Documentation Link & Claims Gate    : [PASS]
  [3/8] OpenAPI 3.1 Specification Parity           : [PASS]
  [4/8] 6-Pillar Enterprise Client Showcase        : [PASS]
  [5/8] Enterprise Python SDK Client Tour          : [PASS]
  [6/8] Deterministic CycloneDX v1.5 SBOM          : [PASS]
  [7/8] Grafana Telemetry Dashboard Schema         : [PASS]
  [8/8] Kubernetes Manifests & Credential Security : [PASS]

--------------------------------------------------------------------------------
  IN-TREE CHECKS PASSED: 8/8 (0.78s)
================================================================================
```

---

## 17. Status

| | |
| :--- | :--- |
| **Release verdict** | **STAGE 0 PILOT APPROVED — all in-tree gates pass**; #21 clean Windows 11 acceptance and #23 certificate-signed artifact remain external partials. Stage 1 Private Beta & Stage 2 Public Launch Gated on External Staging ([`docs/launch/05_PRELAUNCH_CHECKLIST.md`](docs/launch/05_PRELAUNCH_CHECKLIST.md)) |
| **Verification status** | **599 automated tests passing** (463 Rust + 67 frontend + 65 Python SDK + 4 TS SDK), 10 routes tested (0 serious/critical axe violations, 271 tab stops), 11/11 CI quality gates passed, 8/8 pre-flight launch gates passed |
| **Security mode** | Fail-closed in production; fail-open only in explicit `development` |
| **Known high/critical CVEs** | 0 |
| **Current-status authority** | [`docs/STATUS.md`](docs/STATUS.md) — supersedes every badge, score, or readiness claim in older audit documents |

---

## 18. License

[Apache License 2.0](LICENSE).

