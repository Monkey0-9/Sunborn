<div align="center">

# Sunborn

**Reuse LLM work. Keep context, permissions, and freshness in the decision.**

A Rust gateway for exact caching, guarded semantic reuse, and tenant-scoped execution.

[![CI](https://github.com/Monkey0-9/Sunborn/actions/workflows/ci.yml/badge.svg)](https://github.com/Monkey0-9/Sunborn/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Release: Beta gated](https://img.shields.io/badge/Release-Beta%20gated-amber.svg)](docs/STATUS.md)

[Quickstart](#quickstart) · [Connect your app](#connect-your-app) · [Architecture](#architecture) · [Documentation](#documentation) · [Contributing](#contributing)

</div>

---

Sunborn sits between your application and its model provider. It checks whether a
previous result can serve the current request, evaluates the conditions for reuse,
and calls the provider when reuse is unavailable or rejected. Applications access
the gateway through OpenAI-compatible chat endpoints or the Sunborn SDKs.

The project brings request identity, caching, invalidation, execution controls,
and cost accounting into one gateway. The local Docker stack includes a web
playground for exploring requests and their reported cache decisions.

> **Project status — LOCAL VALIDATION - BETA GATED.**
> Local evaluation is available. This checkout is not approved for private beta
> or public production. [Engineering status](docs/STATUS.md) is the authoritative
> record of verified evidence, limitations, and remaining release gates.

## Capabilities

| Capability | What it does | Implementation |
| :--- | :--- | :--- |
| **Exact caching** | Looks up identical requests across in-process and shared cache tiers. | [Cache](crates/sunborn-cache) |
| **Guarded semantic reuse** | Retrieves similar candidates and checks structural differences, including negation, numbers, and entities. | [Semantic engine](crates/sunborn-semantic) |
| **Tenant-scoped identity** | Binds request identity to the tenant, application, model, context, and configuration. | [Identity](crates/sunborn-identity) |
| **Freshness and invalidation** | Tracks dependency epochs and permission changes, with invalidation across replicas. | [Freshness](crates/sunborn-freshness) · [Invalidation](crates/sunborn-invalidation) |
| **Execution reuse** | Classifies effects and checks whether execution plans and their results are eligible for reuse. | [Execution](crates/sunborn-execution) · [Effects](crates/sunborn-effects) |
| **Cost controls** | Tracks spend, quotas, and savings through durable accounting. | [Economics](crates/sunborn-economics) · [Database](crates/sunborn-db) |
| **Reuse evidence** | Produces signed reuse evidence and provides an independent verification tool. | [Proof](crates/sunborn-proof) · [Verifier](apps/sunborn-verify) |
| **Feedback and evaluation** | Collects feedback, rejects replayed events, and evaluates policy changes. | [Learning](crates/sunborn-learning) |

## Quickstart

### 1. Start the local stack

You need **Git**, **Python 3.10+**, and **Docker with Compose v2**. On Windows,
use Docker Desktop with Linux containers. Rust and Node.js run inside the build
containers for this setup.

```sh
git clone https://github.com/Monkey0-9/Sunborn.git
cd Sunborn
python scripts/docker_launch.py --up --build
```

On systems where Python is named `python3`, use that command instead. Windows
users can also double-click [start-docker.bat](start-docker.bat) after cloning.

The launcher builds this checkout, waits for service health, provisions a local
tenant and workload credential, and verifies an authenticated request. The first
build can take several minutes. Wait for **Sunborn is ready** before continuing.

### 2. Open the playground

Open **<http://localhost:3000>**. Simulation mode works immediately; select
**Live mode** to send requests to your local gateway:

| Setting | Value |
| :--- | :--- |
| Gateway URL | `http://localhost:8080` |
| Model | `gpt-4o` |
| API key | The value after `SUNBORN_API_KEY=` in `.env.docker-client` |

The launcher issues a workload key for the `local-playground` tenant with no
administrator privileges. Keep `.env` and `.env.docker-client` private.

> **The default demo needs no model-provider key.** Live mode connects to the
> gateway, but its default responses still come from a mock LLM. Semantic vectors
> use an offline lexical concept-hash embedder. See [Real inference](#real-inference)
> to configure an upstream model and embedding service.

### 3. Manage the stack

```sh
python scripts/docker_launch.py --status
python scripts/docker_launch.py --stop
python scripts/docker_launch.py --up
```

Stopping preserves PostgreSQL and Qdrant data. Restarting reuses the provisioned
tenant and saved credential. Service ports bind to loopback by default.

For port configuration, startup failures, and backend-only rebuilds, see the
[Docker guide](docs/DOCKER_QUICKSTART.md).

## Connect your app

For an existing OpenAI client, set its base URL to
`http://localhost:8080/v1` and use a **Sunborn workload key** as its API key.
Provider credentials belong in the gateway configuration.

### Python example

Install the repository's Python SDK from the project root:

```sh
python -m pip install -e sdk/python
```

Load the credential generated by the launcher into your current terminal:

<details>
<summary><strong>PowerShell</strong></summary>

```powershell
$env:SUNBORN_API_KEY = (Get-Content .env.docker-client -Raw).Trim().Split('=', 2)[1]
```

</details>

<details>
<summary><strong>Bash / Zsh</strong></summary>

```sh
export SUNBORN_API_KEY="$(sed -n 's/^SUNBORN_API_KEY=//p' .env.docker-client | tr -d '\r')"
```

</details>

Run this example in the same terminal. It sends an identical request twice and
prints the cache metadata reported by the gateway:

```python
import os

from sunborn.openai import OpenAI

with OpenAI(
    base_url="http://localhost:8080/v1",
    api_key=os.environ["SUNBORN_API_KEY"],
) as client:
    for attempt in range(1, 3):
        response = client.chat.completions.create(
            model="gpt-4o",
            messages=[{"role": "user", "content": "Explain exact caching in one sentence."}],
            temperature=0.0,
        )
        print(response.choices[0].message.content)
        print(
            f"Request {attempt}: cached={response.sunborn_cached}, "
            f"tier={response.sunborn_tier}"
        )
```

An eligible repeat can be served from the exact cache. Inspect `sunborn_cached`
and `sunborn_tier` to see what happened; existing cache state, admission policy,
and invalidation can affect the result.

The [Python SDK guide](sdk/python/README.md) covers synchronous and asynchronous
clients. See the [TypeScript SDK](sdk/typescript/README.md) for JavaScript and
TypeScript integration, and the [OpenAPI contract](docs/api/openapi.yaml) for
request and response schemas.

## Architecture

The diagram shows the high-level request path. Authentication and tenant admission
precede workload execution; cache candidates must satisfy the applicable reuse
checks before a response is returned.

```mermaid
flowchart TD
    App[Application or playground] --> Auth[Authentication and tenant admission]
    Auth --> Identity[Request identity and context]
    Identity --> Exact{Exact cache lookup}
    Exact -->|Candidate| Checks{Applicable reuse checks}
    Exact -->|Miss| Semantic[Semantic candidate retrieval]
    Semantic -->|Candidate| Checks
    Semantic -->|No candidate| Provider[Model provider]
    Checks -->|Accepted| Reuse[Reuse cached result]
    Checks -->|Rejected or uncertain| Provider
    Provider --> Admission[Cache admission and accounting]
    Admission --> Response[Response to application]
    Reuse --> Response
```

Reuse checks cover structural equivalence, context compatibility, freshness,
permissions, and evidence as applicable to the request path. Execution reuse
also considers the effects of the underlying operations.

### Local deployment

| Service | Role | Default local address |
| :--- | :--- | :--- |
| **Rust gateway** | Request routing, authentication, reuse decisions, and accounting | `http://localhost:8080` |
| **Web playground** | Showcase, simulation, and live gateway interaction | `http://localhost:3000` |
| **PostgreSQL** | Durable metadata, tenant state, and invalidation records | `localhost:5432` |
| **Dragonfly** | Shared exact cache | `localhost:6379` |
| **Qdrant** | Semantic vector storage and retrieval | `http://localhost:6333` |

For component boundaries and design decisions, read the
[architecture dossier](docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md) and
[architecture decision records](docs/adr).

## Real inference

Configure the following variables in the root `.env` or optional `.env` in `deploy/`,
then recreate the gateway with `docker compose up -d gateway`.
Docker does **not** read `.env.local`.

| Variable | Purpose |
| :--- | :--- |
| `SUNBORN_LLM_ORIGIN_URL` | OpenAI-compatible upstream API base URL |
| `SUNBORN_LLM_ORIGIN_API_KEY` | Upstream provider credential; `OPENAI_API_KEY` is a fallback |
| `SUNBORN_EMBEDDING_URL` | HTTP embedding service base URL |
| `SUNBORN_EMBEDDING_API_KEY` | Embedding service credential |
| `SUNBORN_EMBEDDING_MODEL` | Embedding model identifier |

See the [environment template](.env.example) for backend, identity, admission,
and logging settings. Use a model supported by your provider and permitted by
the workload credential. The launcher-issued credential allows `gpt-4o`;
other models require an appropriately issued credential.

Semantic similarity alone does not establish equivalent meaning. The offline
embedder has limited generalization, and guardrails cannot guarantee zero false
reuse on arbitrary prompts. Evaluate your chosen embedder and reuse policies on
representative workloads before relying on semantic hits. Feedback-driven policy
changes also require evaluation and operator controls.

## Operations

| Endpoint | Purpose |
| :--- | :--- |
| `/health` | Gateway liveness |
| `/ready` | Dependency readiness |
| `/version` | Build identity |
| `/metrics` | Gateway telemetry |

Start with container status and gateway logs when diagnosing a local failure:

```sh
docker compose ps
docker compose logs --tail 60 gateway
```

Use [pilot operator onboarding](docs/runbooks/pilot_operator_onboarding.md) for
tenant provisioning and operational checks, [incident playbooks](docs/runbooks/incident_playbooks.md)
for recovery, and the [deployment guide](deploy/README.md) for Compose and
Kubernetes assets.

Production requires durable backends, appropriate secrets, remote key management,
real providers, and completed acceptance evidence. Independent security testing,
operator sign-off, trusted signing, and target-topology load and failover testing
remain release requirements. Track them in [engineering status](docs/STATUS.md)
and the [current backend review](docs/audit/2026-12-12_BACKEND_REVIEW.md).

## Development and verification

For source development, install Rust and Python. Site development also requires
Node.js; CI uses Node.js 22. Run commands from the repository root.

**Rust workspace**

```sh
cargo build --workspace
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-targets --all-features
```

**Documentation and local launcher**

```sh
python scripts/verify_doc_paths.py --strict
python scripts/check_launch_docs.py
python scripts/check_openapi_drift.py
python scripts/test_docker_launch.py
python scripts/generate_sbom.py --check
```

**Web playground**

```sh
npm ci --prefix site
npm run lint --prefix site
npm test --prefix site
npm run build --prefix site
```

Distributed invalidation has a separate harness using real services in an
isolated Compose project. In Bash with Docker available:

```bash
DIST_MODE=exact bash scripts/test_distributed_invalidation.sh
```

Repeat with `semantic`, `replay`, `outbox`, `finops`, and `crash` for the other
scenarios. See [research and reproducibility](research/README.md),
[benchmarks](benchmarks/README.md), and [formal models](formal/README.md) for
evaluation methods and artifacts. Benchmark timings depend on the build,
hardware, workload, and network; in-process timings do not establish HTTP latency.

## Repository map

| Path | Contents |
| :--- | :--- |
| [crates/](crates) | Rust gateway and domain libraries |
| [apps/](apps) | Rebuild and independent verification tools |
| [sdk/](sdk) | Python and TypeScript clients |
| [site/](site) | Web showcase and playground |
| [deploy/](deploy) | Container, Compose, and Kubernetes configuration |
| [migrations/](migrations) | Database schema migrations |
| [scripts/](scripts) | Setup, verification, and operational utilities |
| [tests/](tests) | Repository-level test guidance and fixtures |
| [research/](research) | Datasets, evaluation harnesses, and evidence |
| [benchmarks/](benchmarks) | Performance and semantic reuse measurements |
| [formal/](formal) | Formal models and model-checking guidance |
| [docs/](docs) | Architecture, API contracts, runbooks, and release evidence |

## Documentation

| I want to… | Start here |
| :--- | :--- |
| Run Sunborn locally | [Docker quickstart](docs/DOCKER_QUICKSTART.md) |
| Integrate an application | [Python SDK](sdk/python/README.md) · [TypeScript SDK](sdk/typescript/README.md) · [API contract](docs/api/openapi.yaml) |
| Understand the system | [Architecture](docs/ENTERPRISE_ARCHITECTURE_DOSSIER.md) · [Design decisions](docs/adr) |
| Deploy and operate | [Deployment](deploy/README.md) · [Operator onboarding](docs/runbooks/pilot_operator_onboarding.md) |
| Evaluate readiness | [Current status](docs/STATUS.md) · [Backend review](docs/audit/2026-12-12_BACKEND_REVIEW.md) · [Roadmap](ROADMAP.md) |
| Find more technical material | [Documentation index](docs/README.md) |

## Contributing

Contributions should include reproducible evidence for behavior and performance
claims. Follow the [contribution guide](CONTRIBUTING.md), run the checks relevant
to your change, and describe any checks you could not run in your pull request.
The [CI workflow](.github/workflows/ci.yml) defines the automated gates.

For help, see [support](SUPPORT.md). Report vulnerabilities through the
[security policy](SECURITY.md). Project participation follows the
[code of conduct](CODE_OF_CONDUCT.md) and [governance model](GOVERNANCE.md).

## License

Sunborn is licensed under the [Apache License 2.0](LICENSE).
