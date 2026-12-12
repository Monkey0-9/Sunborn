#!/usr/bin/env python3
"""
Sunborn Enterprise AI Gateway — Automated Zero-Risk Docker Deployment Launcher.

Provides:
  1. Pre-flight host diagnostics (Docker daemon, compose engine, port availability).
  2. Automatic high-entropy cryptographic secret generation for .env.
  3. Fail-safe container lifecycle orchestration with health polling.
  4. End-to-end live synthetic validation across Gateway & Control Plane.
  5. Safe, non-destructive teardown and status inspections.

Zero external Python dependencies (pure standard library).
"""

from __future__ import annotations

import argparse
import http.client
import json
import os
import secrets
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

if os.name == "nt":
    os.system("")  # Enable ANSI colors in Windows Terminal / cmd.exe

ROOT_DIR = Path(__file__).resolve().parent.parent
COMPOSE_FILE = ROOT_DIR / "docker-compose.yml"
ENV_FILE = ROOT_DIR / ".env"
ENV_EXAMPLE = ROOT_DIR / "deploy" / ".env.example"

REQUIRED_PORTS = [
    ("Gateway API", 8080, "GATEWAY_PORT"),
    ("Control Plane (UI)", 3000, "FRONTEND_PORT"),
    ("PostgreSQL", 5432, "POSTGRES_PORT"),
    ("DragonflyDB (Cache)", 6379, "DRAGONFLY_PORT"),
    ("Qdrant (Vectors)", 6333, "QDRANT_PORT"),
]


class Colors:
    CYAN = "\033[96m"
    GREEN = "\033[92m"
    YELLOW = "\033[93m"
    RED = "\033[91m"
    BOLD = "\033[1m"
    RESET = "\033[0m"
    DIM = "\033[2m"


def log_info(msg: str) -> None:
    print(f"{Colors.CYAN}[INFO]{Colors.RESET} {msg}")


def log_success(msg: str) -> None:
    print(f"{Colors.GREEN}[SUCCESS]{Colors.RESET} {msg}")


def log_warn(msg: str) -> None:
    print(f"{Colors.YELLOW}[WARN]{Colors.RESET} {msg}")


def log_error(msg: str) -> None:
    print(f"{Colors.RED}[ERROR]{Colors.RESET} {msg}")


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def check_docker_engine() -> bool:
    log_info("Inspecting Docker daemon and Docker Compose...")
    try:
        proc_docker = subprocess.run(
            ["docker", "info"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc_docker.returncode != 0:
            log_error("Docker daemon is not running. Please start Docker Desktop or dockerd.")
            return False
    except FileNotFoundError:
        log_error("Docker CLI is not found on PATH. Please install Docker.")
        return False
    except subprocess.TimeoutExpired:
        log_error("Timed out communicating with Docker daemon.")
        return False

    try:
        proc_compose = subprocess.run(
            ["docker", "compose", "version"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc_compose.returncode != 0:
            log_error("Docker Compose plugin is not available.")
            return False
        compose_ver = proc_compose.stdout.strip()
        log_success(f"Docker & Compose operational ({compose_ver})")
        return True
    except Exception as e:
        log_error(f"Error checking Docker Compose: {e}")
        return False


def check_ports_available(ignore_docker_containers: bool = False) -> bool:
    log_info("Performing pre-flight port collision checks...")
    conflicts: list[tuple[str, int, str]] = []
    for name, port, env_var in REQUIRED_PORTS:
        if is_port_in_use(port):
            conflicts.append((name, port, env_var))

    if conflicts:
        log_warn(f"Found {len(conflicts)} port(s) currently occupied on 127.0.0.1:")
        for name, port, env_var in conflicts:
            print(f"  - Port {port} ({name}) is in use. (Override via {env_var})")
        if not ignore_docker_containers:
            log_info("If Sunborn containers are already running, use --status or continue.")
            return False
    else:
        log_success("All required ports (8080, 3000, 5432, 6379, 6333) are available on loopback.")
    return True


def ensure_secure_env() -> Path:
    if ENV_FILE.exists():
        log_info(f"Using existing configuration at {ENV_FILE}")
        return ENV_FILE

    log_info("Generating zero-risk, high-entropy cryptographic secrets for .env...")
    pg_pass = secrets.token_hex(16)
    master_kek = secrets.token_hex(32)  # 256-bit AES-GCM KEK
    admin_key = "sunborn-admin-" + secrets.token_hex(16)
    hmac_secret = secrets.token_hex(32)

    env_content = f"""# ==============================================================================
# Sunborn Enterprise AI Gateway — Auto-Generated Deployment Configuration
# Generated with cryptographically secure random entropy (secrets.token_hex)
# ==============================================================================

SUNBORN_ENV=development
HOST=0.0.0.0
PORT=8080

# Authoritative PostgreSQL Database
POSTGRES_USER=sunborn
POSTGRES_DB=sunborn
POSTGRES_PASSWORD={pg_pass}
POSTGRES_URL=postgres://sunborn:{pg_pass}@postgres:5432/sunborn

# Cache & Vector Store
SUNBORN_CACHE_BACKEND=dragonfly
DRAGONFLY_URL=redis://dragonfly:6379
SUNBORN_VECTOR_BACKEND=qdrant
QDRANT_URL=http://qdrant:6333
SUNBORN_DB_BACKEND=postgres

# Cryptographic Keys (256-bit AES-GCM Master KEK)
SUNBORN_MASTER_KEK={master_kek}
SUNBORN_ADMIN_KEY={admin_key}
SUNBORN_LEARNING_HMAC_SECRET={hmac_secret}

# CORS & Browser Bindings
SUNBORN_CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001,https://monkey0-9.github.io

# Upstream LLM Origin (Defaults to built-in mock origin if unset)
# SUNBORN_LLM_ORIGIN_URL=https://api.openai.com/v1
# SUNBORN_LLM_ORIGIN_API_KEY=
"""
    ENV_FILE.write_text(env_content, encoding="utf-8")
    log_success(f"Generated secure .env template at {ENV_FILE}")
    return ENV_FILE


def run_compose_up(services: list[str] | None = None, build: bool = False) -> bool:
    cmd = ["docker", "compose", "-f", str(COMPOSE_FILE), "up", "-d"]
    if build:
        cmd.append("--build")
    if services:
        cmd.extend(services)
    log_info(f"Executing: {' '.join(cmd)}")
    build_env = os.environ.copy()
    if build and not build_env.get("SUNBORN_GIT_SHA"):
        build_env["SUNBORN_GIT_SHA"] = "source-archive"
        try:
            revision = subprocess.run(
                ["git", "rev-parse", "HEAD"], cwd=str(ROOT_DIR),
                capture_output=True, text=True, check=False,
            )
            if revision.returncode == 0:
                build_env["SUNBORN_GIT_SHA"] = revision.stdout.strip()
                dirty = subprocess.run(["git", "status", "--porcelain"], cwd=str(ROOT_DIR),
                                       capture_output=True, text=True, check=True)
                if dirty.stdout.strip():
                    build_env["SUNBORN_GIT_SHA"] += "-dirty"
        except FileNotFoundError:
            pass  # A downloaded ZIP needs Docker and Python, not a Git installation.
    proc = subprocess.run(cmd, cwd=str(ROOT_DIR), env=build_env)
    return proc.returncode == 0


def poll_container_health(
    timeout_secs: int = 120,
    expected_services: list[str] | None = None,
) -> bool:
    required = expected_services or [
        "sunborn-postgres",
        "sunborn-dragonfly",
        "sunborn-qdrant",
        "sunborn-gateway",
        "sunborn-frontend",
    ]
    log_info(f"Waiting for {len(required)} containers to report healthy (timeout {timeout_secs}s)...")
    t0 = time.time()
    while time.time() - t0 < timeout_secs:
        proc = subprocess.run(
            ["docker", "compose", "-f", str(COMPOSE_FILE), "ps", "--format", "json"],
            capture_output=True,
            text=True,
            cwd=str(ROOT_DIR),
        )
        if proc.returncode == 0 and proc.stdout.strip():
            healthy_names: set[str] = set()
            for line in proc.stdout.strip().splitlines():
                try:
                    c = json.loads(line)
                    name = c.get("Name", "")
                    health = c.get("Health", "")
                    if health.lower() == "healthy" and c.get("State") == "running" and name in required:
                        healthy_names.add(name)
                except Exception:
                    continue
            if len(healthy_names) >= len(required):
                print()
                log_success(f"All {len(healthy_names)} containers are healthy!")
                return True
        time.sleep(2)
        print(".", end="", flush=True)
    print()
    log_warn("Timeout reached waiting for container health probes. Run 'docker compose ps' to inspect.")
    return False


def verify_live_endpoints() -> bool:
    settings = local_settings()
    gw_port = settings.get("GATEWAY_PORT", "8080")
    fe_port = settings.get("FRONTEND_PORT", "3000")
    log_info(f"Probing live endpoints (Gateway :{gw_port}, Frontend :{fe_port})...")
    endpoints = [
        ("Gateway Health", f"http://127.0.0.1:{gw_port}/health"),
        ("Gateway Ready", f"http://127.0.0.1:{gw_port}/ready"),
        ("Gateway Version", f"http://127.0.0.1:{gw_port}/version"),
        ("Gateway Metrics", f"http://127.0.0.1:{gw_port}/metrics"),
        ("Frontend UI Health", f"http://127.0.0.1:{fe_port}/api/health"),
    ]
    all_ok = True
    for name, url in endpoints:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Sunborn-Deploy-Verifier/1.0"})
            with urllib.request.urlopen(req, timeout=3) as resp:  # nosemgrep: python.lang.security.audit.dynamic-urllib-use-detected.dynamic-urllib-use-detected
                code = resp.getcode()
                if code == 200:
                    log_success(f"  {name:<22} -> HTTP {code} OK ({url})")
                else:
                    log_warn(f"  {name:<22} -> HTTP {code}")
                    all_ok = False
        except Exception as e:
            log_warn(f"  {name:<22} -> Unreachable ({e})")
            all_ok = False
    return all_ok


def run_status() -> None:
    print(f"\n{Colors.BOLD}{Colors.CYAN}=== Sunborn Deployment Status ==={Colors.RESET}\n")
    subprocess.run(["docker", "compose", "-f", str(COMPOSE_FILE), "ps"], cwd=str(ROOT_DIR))
    print()
    verify_live_endpoints()


def run_stop() -> None:
    log_info("Gracefully stopping Sunborn Docker containers (preserving database volumes)...")
    subprocess.run(["docker", "compose", "-f", str(COMPOSE_FILE), "stop"], cwd=str(ROOT_DIR))
    log_success("Containers stopped.")


def run_down(purge: bool = False) -> None:
    cmd = ["docker", "compose", "-f", str(COMPOSE_FILE), "down"]
    if purge:
        log_warn("Purging named volumes (pgdata, qdrant_data)...")
        cmd.append("-v")
    else:
        log_info("Removing containers and networks while safely preserving named volumes...")
    subprocess.run(cmd, cwd=str(ROOT_DIR))
    log_success("Stack teardown complete.")


def local_settings() -> dict[str, str]:
    values = {}
    for file in (ENV_FILE,):
        if file.exists():
            for line in file.read_text(encoding="utf-8-sig").splitlines():
                if "=" in line and not line.lstrip().startswith("#"):
                    key, value = line.split("=", 1)
                    values[key.strip()] = value.strip().strip("\"'")
    values.update(os.environ)
    return values


def prepare_local_access() -> bool:
    settings = local_settings()
    if settings.get("SUNBORN_ENV", "development") != "development":
        log_info("Local demo credentials are only prepared in development mode.")
        return True
    port = int(settings.get("GATEWAY_PORT", "8080"))
    admin = settings.get("SUNBORN_ADMIN_KEY", "")
    if not admin:
        log_error("Set SUNBORN_ADMIN_KEY in .env before preparing local access.")
        return False
    key_file = ROOT_DIR / ".env.docker-client"
    key = key_file.read_text().strip().split("=", 1)[1] if key_file.exists() else "sb_local_" + secrets.token_hex(32)
    def post(route, data, token):
        # Fixed loopback transport: never follow redirects carrying credentials.
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
        try:
            connection.request("POST", route, body=json.dumps(data),
                headers={"Content-Type": "application/json", "x-api-key": token})
            response = connection.getresponse()
            if response.status != 200:
                raise RuntimeError(f"{route}: HTTP {response.status}")
            return json.loads(response.read())
        finally:
            connection.close()
    try:
        post("/v1/governance/provision", {"tenant_id": "local-playground"}, admin)
        # Preserve an existing credential, including its revocation/expiry policy.
        if not key_file.exists():
            post("/v1/auth/credentials", {"tenant_id": "local-playground",
                "application_id": "local-playground", "raw_key": key,
                "is_admin": False, "allowed_models": ["gpt-4o"]}, admin)
            key_file.write_text("SUNBORN_API_KEY=" + key + "\n")
        post("/v1/chat/completions", {"model": "gpt-4o", "messages": [
            {"role": "user", "content": "Hello Sunborn local setup check"}]}, key)
        log_success("Local tenant and API request verified. API key saved in .env.docker-client.")
        return True
    except Exception as error:
        log_error(f"Local access check failed: {error}. Check the saved credential and gateway logs.")
        return False


def print_access_dashboard() -> None:
    settings = local_settings()
    print("\nSunborn is ready.")
    print("Open: http://localhost:" + settings.get("FRONTEND_PORT", "3000"))
    print("Gateway: http://localhost:" + settings.get("GATEWAY_PORT", "8080"))
    print("For Live mode: use the key in .env.docker-client and model gpt-4o.")
    print("No provider configured means demo answers; see docs/DOCKER_QUICKSTART.md.")
    print("Stop: python scripts/docker_launch.py --stop (keeps your data).")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sunborn Enterprise Zero-Risk Docker Deployment Launcher",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--up", action="store_true", help="Start the full Sunborn deployment stack")
    parser.add_argument("--build", action="store_true", help="Rebuild Docker images before starting")
    parser.add_argument("--open", action="store_true", help="Open the Web Cockpit (http://localhost:3000) in browser")
    parser.add_argument("--brokers", action="store_true", help="Start only broker backends (Postgres, Dragonfly, Qdrant)")
    parser.add_argument("--status", action="store_true", help="Inspect real-time container health and gateway endpoints")
    parser.add_argument("--stop", action="store_true", help="Gracefully stop containers (preserves state)")
    parser.add_argument("--down", action="store_true", help="Tear down containers and network (preserves volumes)")
    parser.add_argument("--purge", action="store_true", help="Tear down containers and PURGE volumes (destructive)")
    parser.add_argument("--check-only", action="store_true", help="Run pre-flight checks and exit")

    args = parser.parse_args()

    # Default action if no flag is passed is --up
    if not any([args.up, args.brokers, args.status, args.stop, args.down, args.check_only]):
        args.up = True

    if args.status:
        run_status()
        return 0

    if args.stop:
        run_stop()
        return 0

    if args.down:
        run_down(purge=args.purge)
        return 0

    # Pre-flight checks
    if not check_docker_engine():
        return 1

    check_ports_available(ignore_docker_containers=True)
    ensure_secure_env()

    if args.check_only:
        log_success("Pre-flight validation complete. Ready to deploy.")
        return 0

    services = ["postgres", "dragonfly", "qdrant"] if args.brokers else None
    if not run_compose_up(services, build=args.build):
        log_error("Failed to start Docker Compose stack.")
        return 1

    expected = (
        ["sunborn-postgres", "sunborn-dragonfly", "sunborn-qdrant"]
        if args.brokers
        else None
    )
    if not poll_container_health(expected_services=expected):
        return 1
    if not args.brokers:
        if not verify_live_endpoints() or not prepare_local_access():
            return 1
        print_access_dashboard()
        if args.open:
            fe_port = local_settings().get("FRONTEND_PORT", "3000")
            webbrowser.open(f"http://localhost:{fe_port}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
