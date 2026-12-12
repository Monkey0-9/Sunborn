# Backend and Docker remediation — 2026-12-12

Scope: current local Docker deployment and backend. Frontend source and its
running container are frozen at the user's request. The earlier modification
to `site/src/lib/live.ts` predates this request and is preserved unchanged.

## Completed implementation

- Durable workload requests reject unprovisioned tenants before cache lookup or
  origin execution. Administrative credentials are no longer a shortcut around
  durable tenant admission. Regression: `tenant_admission_test`.
- Origin FinOps ledger errors propagate to the caller. SQL insert errors cannot
  be replaced by an in-memory success. Spend settlement remains independent;
  operators must reconcile a failed report write against the durable spend ledger
  before retrying an ambiguous paid request.
- The Docker launcher provisions `local-playground`, creates a non-admin credential,
  and verifies a workload request. The saved credential is reused on later starts.
  Secrets are stored in ignored `.env.docker-client`, never printed in the banner.
- An `unhealthy` container is no longer accepted because its status contains the
  substring `healthy`. Stopped containers also fail the check. Startup fails when
  health, endpoint, or workload verification fails. Five launcher regression tests
  cover container states and failure propagation.
- Docker builds accept the source revision and record the Rust compiler version.
  The launcher stamps Git HEAD and a dirty suffix for a modified checkout.
  Production Compose requires an explicit revision. Cargo builds use `--locked`.
- `start-docker.bat` builds the current checkout before starting services.
- The quickstart documents one-click startup, local API access, mock mode,
  configuration files, preserved data, and backend-only updates.
- STATUS and ROADMAP no longer present historical verification as current evidence.

## Verification

- All six distributed modes passed locally: exact, semantic, replay, outbox, finops, crash. Logs are in target/n1-<mode>-review.log (generated, not committed).
- Saved desktop cache preferences no longer override explicit deployment disable flags; the local-control regression suite passes.
- Learning threshold tests now use fixed similarity fixtures instead of model-dependent synonym assumptions.
- Focused Rust tenant-admission and enterprise kill-switch regressions: passed.
- Launcher unit tests: 5 passed.
- Initial launcher execution: all five containers healthy; five HTTP probes passed;
  tenant provisioning, credential creation and workload request passed.
- Rebuilt Docker gateway verified: all five services healthy; workload request 200; unprovisioned admin workload 403; source revision and Rust compiler reported by /version. Frontend container and source hash unchanged.
- Full workspace suite and remote CI results are tracked on PR #43; historical November results do not establish current correctness.

## Remaining work and required evidence

| Item | Why it remains open | Completion requirement |
|---|---|---|
| Real model/embedding service | No configured provider endpoint or credentials in the Docker environment | Choose a local or cloud service, configure it, and verify real inference and semantic quality |
| Distributed N1 release evidence | All six modes passed locally in this review | Retain CI artifacts for the exact release commit |
| External penetration test | Requires an independent engagement and report | Signed report and resolved critical/high findings |
| Pilot operator acceptance | Cannot substitute an agent-run smoke test for operator sign-off | Named operator onboarding transcript |
| Clean-machine installer and trusted signing | Current workstation and local signing do not establish independent acceptance or trust | Clean Windows image acceptance and CA-issued signing certificate |
| Beta and public launch measurements | Cannot produce a billing cycle or quarter of observations in a local session | B1–B5 and L1–L5 evidence from the documented target environment |
| Frontend-only configuration cleanup | Frontend changes explicitly excluded | Review unused frontend token configuration when that scope is authorized |

This review does not authorize public deployment or mark external gates complete.
