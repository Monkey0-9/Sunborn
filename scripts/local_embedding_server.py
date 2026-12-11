#!/usr/bin/env python3
"""
Local OpenAI-compatible Neural Embedding Server for Sunborn
============================================================

Serves POST /v1/embeddings (and POST /embeddings) using SentenceTransformers
(default: BAAI/bge-small-en-v1.5) so Sunborn Gateway can run with a real local
neural embedding model without external API keys.

Usage:
    python scripts/local_embedding_server.py --port 8081
    set SUNBORN_EMBEDDING_URL=http://127.0.0.1:8081/v1
"""

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import List


def create_handler(model, model_name: str):
    class EmbeddingHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args) -> None:  # noqa: A002
            return

        def do_POST(self) -> None:  # noqa: N802
            if self.path not in ("/v1/embeddings", "/embeddings"):
                self.send_response(404)
                self.end_headers()
                return

            content_len = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(content_len)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(exc)}).encode("utf-8"))
                return

            raw_input = payload.get("input", payload.get("text", ""))
            if isinstance(raw_input, str):
                texts: List[str] = [raw_input]
            elif isinstance(raw_input, list):
                texts = [str(item) for item in raw_input]
            else:
                texts = [str(raw_input)]

            vectors = model.encode(texts, normalize_embeddings=True)
            data = [
                {"object": "embedding", "index": idx, "embedding": vec.tolist()}
                for idx, vec in enumerate(vectors)
            ]
            body = json.dumps(
                {"object": "list", "data": data, "model": payload.get("model", model_name)}
            ).encode("utf-8")

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    return EmbeddingHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Local neural embedding server for Sunborn")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8081)
    parser.add_argument("--model", default="BAAI/bge-small-en-v1.5")
    args = parser.parse_args()

    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(args.model)
    server = ThreadingHTTPServer((args.host, args.port), create_handler(model, args.model))
    print(f"Sunborn local embedding server listening on http://{args.host}:{args.port}/v1 (model={args.model})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
