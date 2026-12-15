import fnmatch
import json
import time

import anyio
import httpx
import yaml
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse

from . import db, runs
from .config import KEYS, PRICES

router = APIRouter()
UPSTREAM = {
    "anthropic": ("https://api.anthropic.com", "x-api-key"),
    "openai": ("https://api.openai.com", "authorization"),
    "deepseek": ("https://api.deepseek.com/anthropic", "x-api-key"),
}
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"}
DROP_IN = HOP | {"host", "content-length", "accept-encoding", "x-api-key", "authorization"}
DROP_OUT = HOP | {"content-length", "content-encoding", "date", "server"}
ZERO = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0}


def usage(obj):
    u = obj.get("usage") or (obj.get("message") or {}).get("usage") or (obj.get("response") or {}).get("usage") or {}
    cached = ((u.get("input_tokens_details") or u.get("prompt_tokens_details") or {}).get("cached_tokens")) or 0
    details = u.get("output_tokens_details") or u.get("completion_tokens_details") or {}
    return {
        "input": max((u.get("input_tokens") or u.get("prompt_tokens") or 0) - cached, 0),
        "output": u.get("output_tokens") or u.get("completion_tokens") or 0,
        "cache_read": (u.get("cache_read_input_tokens") or 0) + cached,
        "cache_write": u.get("cache_creation_input_tokens") or 0,
        "reasoning": details.get("thinking_tokens") or details.get("reasoning_tokens") or 0,
    }


def price(model, u):
    for pat, p in (yaml.safe_load(PRICES.read_text()) or {}).items():
        if fnmatch.fnmatchcase(model, pat):
            return (u["input"] * p[0] + u["output"] * p[1] + u["cache_read"] * p[2] + u["cache_write"] * p[3]) / 1e6
    return 0.0


def token_of(request):
    key = request.headers.get("x-api-key")
    if key:
        return key
    scheme, _, value = request.headers.get("authorization", "").partition(" ")
    return value.strip() if scheme.lower() == "bearer" else ""


def merge(seen, raw):
    try:
        obj = json.loads(raw)
    except ValueError:
        return
    if isinstance(obj, dict):
        for k, v in usage(obj).items():
            seen[k] = max(seen[k], v)


@router.api_route("/llm/{provider}/{path:path}", methods=["GET", "POST"])
async def relay(provider: str, path: str, request: Request):
    token = token_of(request)
    run = runs.get(token) if token else None
    if not run:
        return JSONResponse({"error": "unknown key"}, 401)
    if run["status"] == "done":
        return JSONResponse({"error": "run is over"}, 403)
    if provider not in UPSTREAM:
        return JSONResponse({"error": f"unknown provider {provider}"}, 404)
    if not KEYS[provider]:
        return JSONResponse({"error": f"no key for {provider}"}, 503)
    attempt = db.one("select id from attempts where run=? and status='running'", run["id"])
    body = await request.body()
    try:
        model = json.loads(body).get("model") or ""
    except (ValueError, AttributeError):
        model = ""
    base, auth = UPSTREAM[provider]
    headers = {k: v for k, v in request.headers.items() if k not in DROP_IN}
    headers["accept-encoding"] = "identity"
    headers[auth] = f"Bearer {KEYS[provider]}" if auth == "authorization" else KEYS[provider]
    client = httpx.AsyncClient(timeout=600)
    t0 = time.monotonic()
    try:
        up = await client.send(client.build_request(request.method, f"{base}/{path}", params=request.query_params, headers=headers, content=body), stream=True)
    except httpx.HTTPError:
        await client.aclose()
        return JSONResponse({"error": "upstream unreachable"}, 502)
    sse = "text/event-stream" in up.headers.get("content-type", "")

    async def stream():
        seen = dict(ZERO)
        buf, first = b"", None
        try:
            async for chunk in up.aiter_raw():
                if first is None:
                    first = int((time.monotonic() - t0) * 1000)
                buf += chunk
                if sse:
                    *lines, buf = buf.split(b"\n")
                    for line in lines:
                        if line.startswith(b"data:"):
                            merge(seen, line[5:])
                yield chunk
        finally:
            if not sse:
                merge(seen, buf)
            db.x(
                "insert into calls(run, attempt, provider, model, input, output, cache_read, cache_write, reasoning, cost, ms, ttft, status, at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                run["id"], attempt and attempt["id"], provider, model, seen["input"], seen["output"], seen["cache_read"], seen["cache_write"], seen["reasoning"],
                price(model, seen), int((time.monotonic() - t0) * 1000), first, up.status_code, db.now(),
            )
            with anyio.CancelScope(shield=True):
                await up.aclose()
                await client.aclose()

    return StreamingResponse(stream(), up.status_code, {k: v for k, v in up.headers.items() if k not in DROP_OUT})
