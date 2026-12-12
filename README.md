# Sunborn

A Rust gateway for LLM requests, exact and semantic caching, guarded execution
reuse, and tenant-scoped invalidation.

[![CI](https://github.com/Monkey0-9/Sunborn/actions/workflows/ci.yml/badge.svg)](https://github.com/Monkey0-9/Sunborn/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

**Release decision: LOCAL VALIDATION - BETA GATED.**
See [current status](docs/STATUS.md) for evidence and open requirements. Passing
local tests does not establish production readiness or independent certification.

## Start with Docker

On Windows, install Docker Desktop and Python 3, then double-click
**start-docker.bat**. The launcher starts Docker, builds this checkout, waits for
all services, creates a local tenant and API key, and verifies a request.
The first build can take several minutes.

Open **<http://localhost:3000>** when the launcher prints **Sunborn is ready**.
For Live mode, use gateway `http://localhost:8080`, model `gpt-4o`, and the value
of `SUNBORN_API_KEY` saved in `.env.docker-client`. This is a workload key with
no administrator privileges. Keep this file and `.env` private.

From an existing Docker installation on Windows, Linux, or macOS:

```sh
python scripts/docker_launch.py --up --build
```

The stack contains the gateway, PostgreSQL, Dragonfly, Qdrant, and the existing
web showcase/playground. Ports bind to loopback by default. See the
[Docker quickstart](docs/DOCKER_QUICKSTART.md) for setup, troubleshooting, and
backend-only updates.

**Default behavior:** no provider key is required for the demo. Responses come
from a mock LLM, and semantic vectors use an offline lexical concept-hash
embedder. Configure a real model provider and embedding service for real
inference and evaluate semantic reuse on your own workload. The Docker stack
reads the root `.env` and optional environment file in deploy; it does not read
`.env.local`.

```sh
python scripts/docker_launch.py --status
python scripts/docker_launch.py --stop
python scripts/docker_launch.py --up
```

Stopping preserves database and vector data. Restarting reuses the local tenant
and saved key. The launcher fails if service health or the workload check fails.

## What the gateway does

| Area | Responsibility | Implementation |
|---|---|---|
| Identity | Bind cache identity to tenant, application, model, context and configuration | [Identity](crates/sunborn-identity) |
| Exact cache | Serve identical requests through memory and shared cache tiers | [Cache](crates/sunborn-cache) |
| Semantic reuse | Retrieve candidates and apply structural checks before reuse | [Semantic](crates/sunborn-semantic) |
| Guardrails | Detect changes such as negation, numbers and entities; abstain when checks fail | [Guardrails](crates/sunborn-semantic/src/guardrails.rs) |
| Freshness | Track dependency epochs, permissions and invalidation across replicas | [Freshness](crates/sunborn-freshness), [invalidation](crates/sunborn-invalidation) |
| Execution | Classify effects and guard reuse of execution plans | [Execution](crates/sunborn-execution) |
| Learning | Collect feedback, defend against replay and evaluate policy changes | [Learning](crates/sunborn-learning), [gateway learning](crates/sunborn-gateway/src/learning) |
| Economics | Track spend, quotas and savings with durable accounting | [Economics](crates/sunborn-economics), [database](crates/sunborn-db) |
| Proof | Produce and verify reuse evidence and signatures | [Proof](crates/sunborn-proof), [verifier](apps/sunborn-verify) |

```mermaid
flowchart LR
    Client --> Auth[Authentication and tenant admission]
    Auth --> Exact[Exact cache]
    Exact -->|miss| Semantic[Semantic candidates]
    Semantic --> Gates[Structural, context and freshness checks]
    Gates -->|accepted| Cached[Cached response]
    Gates -->|abstain| Origin[Model provider]
    Origin --> Admission[Cache admission and accounting]
```

Semantic similarity alone is not evidence of equivalent meaning. Offline lexical
embeddings have limited generalization, and guardrails cannot guarantee zero false
reuse on arbitrary prompts. Self-learning behavior requires evaluation and
operator controls; this project does not claim unrestricted autonomous improvement.

## Connect an application

The gateway exposes OpenAI-compatible chat endpoints alongside provider adapters.
Use a credential issued for a provisioned tenant. Administrative credentials are
for management; a missing durable tenant is rejected before workload execution.

```python
import os
from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:8080/v1",
    api_key=os.environ["SUNBORN_API_KEY"],
)
response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "Hello Sunborn"}],
)
print(response.choices[0].message.content)
```

The example expects the saved workload key to be set in the process environment.
See [Python SDK](sdk/python/README.md), [TypeScript SDK](sdk/typescript/README.md),
and the [OpenAPI specification](docs/api/openapi.yaml) for contracts and examples.

## Verify a change

Run from the repository root with Rust and Python installed:

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-targets --all-features
python scripts/test_docker_launch.py
python scripts/check_openapi_drift.py
python scripts/verify_doc_paths.py --strict
python scripts/check_launch_docs.py
python scripts/generate_sbom.py --check
```

CI also verifies SDKs, deployment manifests, security controls, and research
artifacts. The workflow badge above shows remote status; test counts and green
results must be tied to a specific commit.

Distributed invalidation has a separate real-runtime harness:

```sh
DIST_MODE=exact bash scripts/test_distributed_invalidation.sh
```

Repeat with `semantic`, `replay`, `outbox`, `finops`, and `crash`. It uses an
isolated test Compose project. See [verification and research](research/README.md)
for datasets and reproducibility. Benchmark timings depend on build profile,
hardware, request mix, dependencies and network; an in-process cache timing is
not an HTTP latency guarantee.

## Operate and troubleshoot

- [Docker quickstart](docs/DOCKER_QUICKSTART.md): startup, keys, configuration and stopping.
- [Pilot onboarding](docs/runbooks/pilot_operator_onboarding.md): tenant provisioning and operational checks.
- [Incident playbooks](docs/runbooks/incident_playbooks.md): failures and recovery.
- [Deployment](deploy/README.md): Compose and Kubernetes assets.
- [Security policy](SECURITY.md): disclosure and security boundaries.
- [Current backend review](docs/audit/2026-12-12_BACKEND_REVIEW.md): completed fixes and outstanding evidence.

Useful endpoints: `/health` for liveness, `/ready` for dependencies, `/version`
for build identity, and `/metrics` for telemetry. Inspect failures with
`docker compose ps` and `docker compose logs --tail 60 gateway`.

Production requires durable backends, appropriate secrets, remote key management,
real provider configuration, and the documented acceptance evidence. A local
Docker demo does not satisfy those requirements.

## Repository map

| Directory | Contents |
|---|---|
| `crates/` | Rust gateway and domain libraries |
| `apps/` | Rebuild and independent verification tools |
| `migrations/` | Database schema migrations |
| `deploy/` | Container, Compose and Kubernetes configuration |
| `scripts/` | Setup, verification and operational tools |
| `sdk/` | Python and TypeScript clients |
| `research/`, `benchmarks/`, `formal/` | Evaluation, measurements and formal models |
| `site/` | Existing web showcase and playground |
| `docs/` | Architecture, contracts, runbooks and release evidence |

See [CONTRIBUTING](CONTRIBUTING.md) for contribution conventions and
[ROADMAP](ROADMAP.md) for gated milestones. Independent penetration testing,
operator acceptance, trusted signing, and sustained production measurements
remain evidence requirements; they cannot be marked complete by editing docs.

## License

[Apache License 2.0](LICENSE).
