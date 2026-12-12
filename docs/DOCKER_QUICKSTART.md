# Run Sunborn on Windows

Install Docker Desktop and Python 3, then double-click `start-docker.bat` in the
project folder. Wait for **Sunborn is ready**. The first build can take several
minutes. The launcher starts Docker, builds the current checkout, waits for all
five services, provisions a local tenant, and checks an authenticated request.

Open <http://localhost:3000>. The existing frontend is served without source changes.
Its simulation works immediately. To use Live mode, enter:

| Setting | Value |
|---|---|
| Gateway URL | `http://localhost:8080` |
| Sunborn API key | Open `.env.docker-client` in the project folder and copy the value after `SUNBORN_API_KEY=` |
| Model | `gpt-4o` |

The local key belongs to the provisioned `local-playground` tenant and has no
administrative privileges. Keep `.env` and `.env.docker-client` private. Both are
ignored by Git. The launcher does not print either key. Keep the key in the tab
when using Live mode. Default Docker ports listen only on this computer.

With no provider credentials, responses come from the built-in mock and embeddings
use the offline concept-hash provider. This is a functional local demonstration;
it does not call a real language model. Configure the documented provider variables
in the root `.env` file (or the optional .env file inside deploy) for real inference. `.env.local` is not loaded by Docker.
Use an allowed model supported by that provider when issuing a workload credential.
Do not enable production mode until its remote KMS and provider requirements pass.

## Everyday commands

Run these from the project folder:

```powershell
python scripts/docker_launch.py --status
python scripts/docker_launch.py --stop
python scripts/docker_launch.py --up
```

Stopping preserves database and vector data. Double-clicking `start-docker.bat`
again rebuilds the current checkout and reuses the existing tenant and key.

If startup fails, run `docker compose ps` and `docker compose logs --tail 60 gateway`.
The launcher exits with an error if a container is unhealthy, an endpoint fails,
or the local workload request fails. A revoked or expired saved key is not silently
reactivated: an administrator must issue a replacement.

## Backend-only update

This preserves the running frontend container:

```powershell
$env:SUNBORN_GIT_SHA = (git rev-parse HEAD).Trim()
if (git status --porcelain) { $env:SUNBORN_GIT_SHA += '-dirty' }
docker compose build gateway
docker compose up -d --no-deps gateway
```

Check <http://localhost:8080/version> for the source revision and Rust compiler.
Production Compose requires an explicit source revision. Local source archives
without Git are labelled `source-archive`; set `SUNBORN_GIT_SHA` explicitly when
you know their source revision.
