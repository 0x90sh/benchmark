import fnmatch
import json
import time

import anyio
import httpx
import yaml
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

from . import db, runs
from .config import KEYS, PRICES

router = APIRouter()
MESSAGES = {"v1/messages": "POST", "v1/messages/count_tokens": "POST", "v1/models": "GET"}
UPSTREAM = {
    "anthropic": ("https://api.anthropic.com", "x-api-key", MESSAGES),
    "openai": ("https://api.openai.com", "authorization", {"v1/responses": "POST", "v1/chat/completions": "POST", "v1/models": "GET"}),
    "deepseek": ("https://api.deepseek.com/anthropic", "x-api-key", MESSAGES),
}
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"}
DROP_IN = HOP | {"host", "content-length", "accept-encoding", "x-api-key", "authorization"}
DROP_OUT = HOP | {"content-length", "content-encoding", "date", "server"}
ZERO = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0}


def dic(x):
    return x if isinstance(x, dict) else {}


def num(x):
    return x if isinstance(x, int) and not isinstance(x, bool) else 0


def usage(obj):
    u = dic(obj.get("usage")) or dic(dic(obj.get("message")).get("usage")) or dic(dic(obj.get("response")).get("usage"))
    cached = num(dic(u.get("input_tokens_details") or u.get("prompt_tokens_details")).get("cached_tokens"))
    details = dic(u.get("output_tokens_details") or u.get("completion_tokens_details"))
    return {
        "input": max(num(u.get("input_tokens") or u.get("prompt_tokens")) - cached, 0),
        "output": num(u.get("output_tokens") or u.get("completion_tokens")),
        "cache_read": num(u.get("cache_read_input_tokens")) + cached,
        "cache_write": num(u.get("cache_creation_input_tokens")),
        "reasoning": num(details.get("thinking_tokens") or details.get("reasoning_tokens")),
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
    except (ValueError, RecursionError):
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
    base, auth, paths = UPSTREAM[provider]
    if ".." in path or paths.get(path) != request.method:
        return JSONResponse({"error": "path not allowed"}, 403)
    body = await request.body()
    try:
        sent = json.loads(body)
        model = sent.get("model")
    except (ValueError, AttributeError):
        sent, model = None, None
    if provider == "openai" and isinstance(sent, dict) and sent.get("background") is True:
        return JSONResponse({"error": "background requests are not allowed"}, 403)
    if not KEYS[provider]:
        return JSONResponse({"error": f"no key for {provider}"}, 503)
    attempt = db.one("select id from attempts where run=? and status='running'", run["id"])
    model = model if isinstance(model, str) else ""
    headers = {k: v for k, v in request.headers.items() if k not in DROP_IN}
    headers["accept-encoding"] = "identity"
    headers[auth] = f"Bearer {KEYS[provider]}" if auth == "authorization" else KEYS[provider]
    client = httpx.AsyncClient(timeout=600)
    t0 = time.monotonic()
    try:
        up = await client.send(client.build_request(request.method, f"{base}/{path}", params=request.query_params, headers=headers, content=body), stream=True)
    except BaseException as e:
        with anyio.CancelScope(shield=True):
            await client.aclose()
        if isinstance(e, httpx.HTTPError):
            return JSONResponse({"error": "upstream unreachable"}, 502)
        raise
    sse = "text/event-stream" in up.headers.get("content-type", "")

    seen, saved = dict(ZERO), []
    state = {"first": None, "buf": b""}

    def record():
        if saved:
            return
        saved.append(1)
        if not sse:
            merge(seen, state["buf"])
        db.x(
            "insert into calls(run, attempt, provider, model, input, output, cache_read, cache_write, reasoning, cost, ms, ttft, status, at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            run["id"], attempt and attempt["id"], provider, model, seen["input"], seen["output"], seen["cache_read"], seen["cache_write"], seen["reasoning"],
            price(model, seen), int((time.monotonic() - t0) * 1000), state["first"], up.status_code, db.now(),
        )

    async def close():
        with anyio.CancelScope(shield=True):
            await up.aclose()
            await client.aclose()

    async def finish():
        try:
            record()
        finally:
            await close()

    async def stream():
        try:
            async for chunk in up.aiter_raw():
                if state["first"] is None:
                    state["first"] = int((time.monotonic() - t0) * 1000)
                state["buf"] += chunk
                if sse:
                    *lines, state["buf"] = state["buf"].split(b"\n")
                    for line in lines:
                        if line.startswith(b"data:"):
                            merge(seen, line[5:])
                yield chunk
        finally:
            await finish()

    return StreamingResponse(stream(), up.status_code, {k: v for k, v in up.headers.items() if k not in DROP_OUT}, background=BackgroundTask(finish))
