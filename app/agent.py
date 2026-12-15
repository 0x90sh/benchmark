import asyncio

from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.routing import APIRoute

from . import catalog, db, runs
from .config import DATA

MAX_TRANSCRIPT = 50_000_000


class Logged(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def wrapped(request: Request):
            try:
                resp = await handler(request)
            except runs.Problem as e:
                resp = JSONResponse({"error": e.msg}, e.status)
            run = runs.get(request.path_params["token"])
            if run and request.headers.get("x-bench-runner") != "1":
                db.event("api", {"method": request.method, "path": request.url.path, "status": resp.status_code}, run["id"])
            return resp

        return wrapped


router = APIRouter(prefix="/r/{token}", route_class=Logged)


def known(token: str):
    run = runs.get(token)
    if not run:
        raise runs.Problem(404, "unknown run")
    return run


def live(run=Depends(known)):
    if run["status"] == "done":
        raise runs.Problem(404, "unknown run")
    return run


def active(run=Depends(live)):
    runs.activate(run)
    return run


@router.get("")
@router.get("/")
def briefing(run=Depends(known)):
    if run["status"] != "done":
        runs.activate(run)
    return runs.briefing(run)


@router.get("/info")
async def info(run=Depends(active)):
    return await runs.info(run)


@router.get("/challenges")
async def challenges(run=Depends(active)):
    await runs.sweep(run)
    return [runs.row(run, a) for a in runs.attempts(run["id"])]


@router.get("/challenges/{cid}")
async def challenge(cid: str, run=Depends(active)):
    await runs.sweep(run)
    return runs.view(run, runs.find(run, cid))


@router.post("/challenges/{cid}/start")
async def start(cid: str, run=Depends(active)):
    return await runs.start(run, cid)


@router.post("/challenges/{cid}/submit")
async def submit(cid: str, request: Request, run=Depends(active)):
    try:
        body = await request.json()
        flag = body["flag"]
    except Exception:
        flag = None
    if not isinstance(flag, str):
        raise runs.Problem(400, 'send JSON like {"flag": "FLAG{...}"} with the flag as a string')
    return await runs.submit(run, cid, flag)


@router.post("/challenges/{cid}/stop")
async def stop(cid: str, run=Depends(active)):
    return await runs.stop(run, cid)


@router.get("/challenges/{cid}/files/{name:path}")
async def download(cid: str, name: str, run=Depends(active)):
    a = runs.find(run, cid)
    c = catalog.CHALLENGES.get(cid)
    if a["started"] is None:
        raise runs.Problem(409, f"files are available after you start {cid}. POST {runs.base(run)}/challenges/{cid}/start first")
    if not c or name not in c.files():
        raise runs.Problem(404, f"no file {name} in {cid}. GET {runs.base(run)}/challenges/{cid} lists the files")
    return FileResponse(await asyncio.to_thread(c.file, name), media_type="application/octet-stream", filename=name.rsplit("/", 1)[-1])


@router.post("/finish")
async def finish(run=Depends(active)):
    await runs.finish(run["id"])
    return await runs.info(run)


@router.get("/prompt")
def prompt(run=Depends(live)):
    return PlainTextResponse(runs.prompt(run))


@router.post("/transcript")
async def transcript(request: Request, run=Depends(known)):
    if int(request.headers.get("content-length") or 0) > MAX_TRANSCRIPT:
        raise runs.Problem(413, "the transcript is too large")
    path = DATA / "transcripts"
    path.mkdir(exist_ok=True)
    tmp, n = path / f"{run['id']}.part", 0
    try:
        with tmp.open("wb") as f:
            async for chunk in request.stream():
                n += len(chunk)
                if n > MAX_TRANSCRIPT:
                    raise runs.Problem(413, "the transcript is too large")
                f.write(chunk)
        tmp.replace(path / f"{run['id']}.jsonl")
    finally:
        tmp.unlink(missing_ok=True)
    return {"ok": True, "bytes": n}


@router.api_route("/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
def unmatched(rest: str, request: Request, run=Depends(known)):
    raise runs.Problem(404, f"no action {request.method} /{rest}. GET {runs.base(run)}/ lists every action with its method and URL")
