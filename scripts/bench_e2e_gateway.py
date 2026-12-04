#!/usr/bin/env python3
"""Deterministic End-to-End Smoke & Performance Benchmark for Sunborn Gateway."""

from __future__ import annotations

import argparse
import concurrent.futures
import http.client
import json
import os
import platform
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(round((pct / 100.0) * (len(ordered) - 1)))))
    return round(ordered[idx], 3)


def summarize_latencies(values: list[float]) -> dict[str, float]:
    return {
        "count": float(len(values)),
        "p50_ms": percentile(values, 50.0),
        "p95_ms": percentile(values, 95.0),
        "p99_ms": percentile(values, 99.0),
        "mean_ms": round(statistics.mean(values), 3) if values else 0.0,
    }


def make_mock_handler(upstream_delay_ms: float, counter: dict[str, int], lock: threading.Lock):
    class MockOpenAIHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def do_GET(self) -> None:
            if self.path.endswith("/models"):
                payload = json.dumps({"object": "list", "data": [{"id": "gpt-4o"}]}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            body = json.loads(raw.decode("utf-8"))
            if upstream_delay_ms > 0:
                time.sleep(upstream_delay_ms / 1000.0)
            with lock:
                counter["calls"] += 1
                call_id = counter["calls"]

            model = body.get("model", "gpt-4o")
            messages = body.get("messages", [])
            user_text = messages[-1].get("content", "") if messages else ""
            resp = {
                "id": f"chatcmpl-bench-{call_id}",
                "object": "chat.completion",
                "created": int(time.time()),
                "model": model,
                "choices": [
                    {
                        "index": 0,
                        "message": {
                            "role": "assistant",
                            "content": f"Deterministic response #{call_id}: {user_text[:64]}",
                        },
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 16,
                    "completion_tokens": 12,
                    "total_tokens": 28,
                },
            }
            payload = json.dumps(resp).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    return MockOpenAIHandler


def http_json(
    url: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], Any, float]:
    parsed_url = urlsplit(url)
    if parsed_url.scheme != "http" or not parsed_url.hostname or not parsed_url.port:
        raise ValueError(f"Only loopback http://host:port URLs are permitted, got {url!r}")
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = {"Content-Type": "application/json"}
    if data is not None:
        req_headers["Content-Length"] = str(len(data))
    if headers:
        req_headers.update(headers)
    path = parsed_url.path or "/"
    if parsed_url.query:
        path = f"{path}?{parsed_url.query}"

    t0 = time.perf_counter()
    conn = http.client.HTTPConnection(parsed_url.hostname, parsed_url.port, timeout=10)
    try:
        conn.request(method, path, body=data, headers=req_headers)
        resp = conn.getresponse()
        raw = resp.read().decode("utf-8", errors="replace")
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        resp_headers = {k.lower(): v for k, v in resp.getheaders()}
        try:
            parsed = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            parsed = {"raw_error": raw}
        return resp.status, resp_headers, parsed, elapsed_ms
    finally:
        conn.close()


def get_process_rss_mb(pid: int) -> float | None:
    if platform.system() == "Windows":
        try:
            out = subprocess.check_output(
                ["powershell", "-NoProfile", "-Command", f"(Get-Process -Id {pid}).WorkingSet64"],
                text=True,
                timeout=3,
            ).strip()
            return round(int(out) / (1024 * 1024), 2)
        except Exception:
            return None
    proc_status = Path(f"/proc/{pid}/status")
    if proc_status.exists():
        for line in proc_status.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("VmRSS:"):
                kb = int(line.split()[1])
                return round(kb / 1024.0, 2)
    return None


def resolve_gateway_binary(project_root: Path) -> Path:
    exe = "sunborn-gateway.exe" if platform.system() == "Windows" else "sunborn-gateway"
    release = project_root / "target" / "release" / exe
    if release.exists():
        return release
    debug = project_root / "target" / "debug" / exe
    if debug.exists():
        return debug
    raise FileNotFoundError("sunborn-gateway binary not found in target/release or target/debug")


def main() -> int:
    parser = argparse.ArgumentParser(description="Sunborn E2E Gateway Benchmark & Smoke Harness")
    parser.add_argument("--upstream-delay-ms", type=float, default=15.0)
    parser.add_argument("--exact-iters", type=int, default=100)
    parser.add_argument("--miss-iters", type=int, default=20)
    parser.add_argument("--output", help="Optional path to write JSON benchmark report")
    args = parser.parse_args()

    project_root = Path(__file__).resolve().parent.parent
    bin_path = resolve_gateway_binary(project_root)

    mock_counter = {"calls": 0}
    mock_lock = threading.Lock()
    mock_server = ThreadingHTTPServer(
        ("127.0.0.1", 0),
        make_mock_handler(args.upstream_delay_ms, mock_counter, mock_lock),
    )
    mock_port = mock_server.server_address[1]
    mock_thread = threading.Thread(target=mock_server.serve_forever, daemon=True)
    mock_thread.start()

    gw_port = free_port()
    temp_dir = Path(tempfile.mkdtemp(prefix="sunborn_e2e_bench_"))
    env = os.environ.copy()
    env.update(
        {
            "SUNBORN_ENV": "development",
            "HOST": "127.0.0.1",
            "PORT": str(gw_port),
            "SUNBORN_CACHE_BACKEND": "memory",
            "SUNBORN_VECTOR_BACKEND": "memory",
            "SUNBORN_DB_BACKEND": "memory",
            "SUNBORN_LLM_ORIGIN_URL": f"http://127.0.0.1:{mock_port}/v1",
            "OPENAI_API_KEY": "sk-bench-mock-key-1234",
            "SUNBORN_API_KEYS": "bench-key-1:bench-tenant:bench-app:false",
            "SUNBORN_LOCAL_SETTINGS_PATH": str(temp_dir / "local_settings.json"),
            "SUNBORN_LOCAL_CACHE_DIR": str(temp_dir / "cache"),
            "RUST_LOG": "warn",
        }
    )

    gw_proc: subprocess.Popen[str] | None = None
    try:
        t_spawn = time.perf_counter()
        gw_proc = subprocess.Popen(
            [str(bin_path), "serve"],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            text=True,
        )

        base_url = f"http://127.0.0.1:{gw_port}"
        cold_start_ms = None
        for _ in range(100):
            if gw_proc.poll() is not None:
                raise RuntimeError(f"Gateway exited prematurely with code {gw_proc.returncode}")
            try:
                status, _, body, _ = http_json(f"{base_url}/health")
                if status == 200 and body.get("status") == "healthy":
                    cold_start_ms = round((time.perf_counter() - t_spawn) * 1000.0, 2)
                    break
            except Exception:
                pass
            time.sleep(0.05)

        if cold_start_ms is None:
            raise RuntimeError("Gateway healthcheck timed out")

        rss_mb = get_process_rss_mb(gw_proc.pid)

        # 1. Upstream Pass-Through (Miss) Latency
        miss_latencies: list[float] = []
        for i in range(args.miss_iters):
            status, _, _, dt = http_json(
                f"{base_url}/v1/chat/completions",
                method="POST",
                headers={"x-api-key": "bench-key-1"},
                payload={
                    "model": "gpt-4o",
                    "messages": [{"role": "user", "content": f"Unique benchmark query #{i} about Rust atomics."}],
                    "temperature": 0.0,
                },
            )
            if status != 200:
                raise RuntimeError(f"Miss request #{i} failed with HTTP {status}")
            miss_latencies.append(dt)

        # 2. Exact-Cache Hit Latency
        exact_prompt = "Explain why deterministic AST guardrails prevent negation false hits in one sentence."
        # Warm exact cache
        st_warm, _, _, _ = http_json(
            f"{base_url}/v1/chat/completions",
            method="POST",
            headers={"x-api-key": "bench-key-1"},
            payload={"model": "gpt-4o", "messages": [{"role": "user", "content": exact_prompt}], "temperature": 0.0},
        )
        if st_warm != 200:
            raise RuntimeError(f"Warmup request failed with HTTP {st_warm}")

        calls_before_exact = mock_counter["calls"]
        exact_latencies: list[float] = []
        for i in range(args.exact_iters):
            status, _, _, dt = http_json(
                f"{base_url}/v1/chat/completions",
                method="POST",
                headers={"x-api-key": "bench-key-1"},
                payload={"model": "gpt-4o", "messages": [{"role": "user", "content": exact_prompt}], "temperature": 0.0},
            )
            if status != 200:
                raise RuntimeError(f"Exact hit request #{i} failed with HTTP {status}")
            exact_latencies.append(dt)
        upstream_calls_during_exact = mock_counter["calls"] - calls_before_exact

        # 3. Live BYOK Vault Hot-Reload Under Concurrent Load
        stop_flag = threading.Event()
        load_errors: list[str] = []
        load_count = {"ok": 0}
        load_lock = threading.Lock()

        def worker() -> None:
            while not stop_flag.is_set():
                st, _, _, _ = http_json(
                    f"{base_url}/v1/chat/completions",
                    method="POST",
                    headers={"x-api-key": "bench-key-1"},
                    payload={"model": "gpt-4o", "messages": [{"role": "user", "content": exact_prompt}], "temperature": 0.0},
                )
                if st != 200:
                    load_errors.append(f"HTTP {st}")
                else:
                    with load_lock:
                        load_count["ok"] += 1

        reload_latencies: list[float] = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(worker) for _ in range(4)]
            time.sleep(0.2)
            for _ in range(5):
                st_add, _, _, dt_add = http_json(
                    f"{base_url}/v1/local/providers",
                    method="POST",
                    payload={"provider": "groq", "api_key": "gsk-bench-test-key-1234", "base_url": f"http://127.0.0.1:{mock_port}/v1"},
                )
                if st_add != 200:
                    load_errors.append(f"POST /v1/local/providers -> HTTP {st_add}")
                reload_latencies.append(dt_add)

                st_del, _, _, dt_del = http_json(
                    f"{base_url}/v1/local/providers/groq",
                    method="DELETE",
                )
                if st_del != 200:
                    load_errors.append(f"DELETE /v1/local/providers/groq -> HTTP {st_del}")
                reload_latencies.append(dt_del)
            stop_flag.set()
            for f in futs:
                f.result()

        if load_errors:
            raise RuntimeError(f"Errors during concurrent hot-reload: {load_errors[:5]}")

        # 4. Diagnostics & Secret-Redaction Verification
        st_diag, _, diag_body, _ = http_json(f"{base_url}/v1/local/status")
        if st_diag != 200:
            raise RuntimeError(f"GET /v1/local/status failed: HTTP {st_diag}")
        raw_diag = json.dumps(diag_body)
        if "sk-bench-mock-key" in raw_diag or "gsk-bench-test-key" in raw_diag:
            raise RuntimeError("Secret leaked in /v1/local/status diagnostics!")

        report = {
            "binary": str(bin_path),
            "platform": f"{platform.system()} {platform.release()} ({platform.machine()})",
            "cold_start_ms": cold_start_ms,
            "rss_memory_mb": rss_mb,
            "upstream_delay_ms": args.upstream_delay_ms,
            "upstream_miss": summarize_latencies(miss_latencies),
            "exact_cache_hit": {
                **summarize_latencies(exact_latencies),
                "upstream_calls_leaked": upstream_calls_during_exact,
            },
            "hot_reload_under_load": {
                "concurrent_requests_ok": load_count["ok"],
                "errors": len(load_errors),
                "reload_api": summarize_latencies(reload_latencies),
            },
            "diagnostics": diag_body.get("diagnostics", {}),
        }

        print(json.dumps(report, indent=2))
        if args.output:
            out_path = Path(args.output)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        return 0
    finally:
        if gw_proc is not None and gw_proc.poll() is None:
            gw_proc.terminate()
            try:
                gw_proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                gw_proc.kill()
        mock_server.shutdown()
        shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
