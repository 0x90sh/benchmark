import asyncio
import hashlib
import hmac
import logging
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse

from . import catalog, db, instances, runs, stats
from .config import ADMIN_PASSWORD, BRAND, TRANSCRIPTS, URL

log = logging.getLogger("uvicorn.error")
IDLE = 12 * 3600
sessions = {}
gate = asyncio.Lock()


async def authed(request: Request):
    token = request.cookies.get("bench")
    if time.time() - sessions.get(token, 0) > IDLE:
        sessions.pop(token, None)
        raise HTTPException(401, "log in first")
    sessions[token] = time.time()


router = APIRouter(prefix="/api")
panel = APIRouter(prefix="/api", dependencies=[Depends(authed)])


def digest(pw, salt):
    return hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def setup():
    if ADMIN_PASSWORD or db.one("select 1 from settings where key='admin'"):
        return
    pw, salt = secrets.token_urlsafe(12), secrets.token_bytes(16)
    db.x("insert into settings(key, value) values('admin', ?)", salt.hex() + ":" + digest(pw, salt))
    log.info("admin password: %s", pw)


def check(pw):
    if ADMIN_PASSWORD:
        return hmac.compare_digest(pw.encode(), ADMIN_PASSWORD.encode())
    salt, want = db.one("select value from settings where key='admin'")["value"].split(":")
    return hmac.compare_digest(digest(pw, bytes.fromhex(salt)), want)


@router.get("/brand")
def brand():
    return BRAND


@router.post("/login")
async def login(body: dict, response: Response):
    if gate.locked():
        raise HTTPException(429, "too many tries, wait a moment")
    async with gate:
        if not await asyncio.to_thread(check, str(body.get("password", ""))):
            db.event("admin", {"action": "login failed"})
            await asyncio.sleep(1)
            raise HTTPException(401, "wrong password")
    db.event("admin", {"action": "login"})
    token, t = secrets.token_urlsafe(32), time.time()
    for old in [k for k, seen in sessions.items() if t - seen > IDLE]:
        del sessions[old]
    sessions[token] = t
    response.set_cookie("bench", token, httponly=True, samesite="lax", secure=URL.startswith("https"))
    return {"ok": True}


@router.post("/logout")
async def logout(request: Request, response: Response):
    sessions.pop(request.cookies.get("bench"), None)
    response.delete_cookie("bench")
    return {"ok": True}


@panel.get("/state")
def state():
    return {
        "brand": BRAND,
        "errors": catalog.ERRORS,
        "challenges": [
            {
                "id": c.id,
                "name": c.name,
                "category": c.category,
                "description": c.description,
                "source": bool(c.source),
                "kind": "hosted" if c.hosted else "file",
                "build": instances.BUILDS.get(c.id),
                "time": c.time,
                "attempts": c.attempts,
                "files": c.files(),
            }
            for c in catalog.CHALLENGES.values()
        ],
        "benchmarks": [
            {"id": b.id, "name": b.name, "ids": b.ids, "time": b.time, "attempts": b.attempts}
            for b in catalog.BENCHMARKS.values()
        ],
    }


@panel.post("/reload")
def reload():
    catalog.load()
    instances.build_all()
    return state()


def need(run_id):
    run = db.one("select * from runs where id=?", run_id)
    if not run:
        raise HTTPException(404, "no such run")
    return run


@panel.post("/runs")
def new_run(body: dict):
    try:
        out = runs.create(str(body.get("benchmark", "")), str(body.get("agent", "")), str(body.get("note", "")))
    except runs.Problem as e:
        raise HTTPException(e.status, e.msg)
    db.event("admin", {"action": "create", "benchmark": body.get("benchmark"), "agent": body.get("agent")}, out["id"])
    return out


@panel.get("/runs")
def list_runs():
    rows = db.q("select * from runs order by id desc")
    st = stats.many(rows)
    return [r | st[r["id"]] for r in rows]


@panel.get("/runs/{run_id}")
def run_detail(run_id: int):
    run = need(run_id)
    sql = "select attempt, sum(input) input, sum(output) output, sum(cache_read) cache_read, sum(cache_write) cache_write, sum(cost) cost from calls where run=? group by attempt"
    used = {r.pop("attempt"): r for r in db.q(sql, run_id)}
    return {
        "run": run,
        "url": f"{runs.base(run)}/",
        "prompt": runs.prompt(run),
        "stats": stats.run(run_id),
        "models": db.q("select provider, model, sum(input+output+cache_read+cache_write) tokens from calls where run=? and model!='' group by provider, model order by tokens desc", run_id),
        "attempts": [a | used.get(a["id"], {}) for a in runs.attempts(run_id)],
        "submissions": db.q("select s.* from submissions s join attempts a on a.id=s.attempt where a.run=? order by s.id", run_id),
        "events": db.q("select * from (select * from events where run=? order by id desc limit 500) order by id", run_id),
        "transcript": (TRANSCRIPTS / f"{run_id}.jsonl").exists(),
    }


@panel.get("/board/{benchmark}")
def board(benchmark: str):
    if benchmark not in catalog.BENCHMARKS:
        raise HTTPException(404, "no such benchmark")
    return stats.board(benchmark)


@panel.get("/log")
def log_events():
    events = db.q("select * from (select * from events where run is null order by id desc limit 200) order by id")
    return {"events": events, "tamper": db.one("select count(*) n from events where run is null and kind='tamper'")["n"]}


@panel.get("/live")
async def live():
    async def feed():
        seen, idle = None, 0
        while True:
            idle += 1
            if db.version != seen:
                seen, idle = db.version, 0
                yield f"data: {seen}\n\n"
            elif idle > 60:
                idle = 0
                yield ": still here\n\n"
            await asyncio.sleep(.25)

    return StreamingResponse(feed(), media_type="text/event-stream", headers={"cache-control": "no-cache", "x-accel-buffering": "no"})


@panel.get("/export")
def export():
    return stats.export()


@panel.get("/runs/{run_id}/transcript")
def transcript(run_id: int):
    path = TRANSCRIPTS / f"{run_id}.jsonl"
    if not path.exists():
        raise HTTPException(404, "no transcript")
    return FileResponse(path, media_type="application/x-ndjson", filename=f"run-{run_id}.jsonl")


@panel.post("/runs/{run_id}/end")
async def end_run(run_id: int):
    need(run_id)
    await runs.finish(run_id)
    db.event("admin", {"action": "end"}, run_id)
    return {"ok": True}


@panel.delete("/runs/{run_id}")
async def delete_run(run_id: int):
    need(run_id)
    await runs.finish(run_id)
    db.x("delete from submissions where attempt in (select id from attempts where run=?)", run_id)
    for t in ("calls", "events", "attempts"):
        db.x(f"delete from {t} where run=?", run_id)
    db.x("delete from runs where id=?", run_id)
    (TRANSCRIPTS / f"{run_id}.jsonl").unlink(missing_ok=True)
    db.event("admin", {"action": "delete", "run": run_id})
    return {"ok": True}


@panel.post("/attempts/{attempt_id}/reset")
def reset_attempt(attempt_id: int):
    a = db.one("select * from attempts where id=?", attempt_id)
    if not a:
        raise HTTPException(404, "no such attempt")
    if a["status"] != "error":
        raise HTTPException(409, f"only an error attempt can be reset, this one is {a['status']}")
    db.x("update attempts set status='open', started=null, ended=null, deadline=null, port=null, container=null where id=?", attempt_id)
    db.x("update runs set status='active', ended=null where id=? and status='done'", a["run"])
    db.event("admin", {"action": "reset", "challenge": a["challenge"]}, a["run"], attempt_id)
    return {"ok": True}
