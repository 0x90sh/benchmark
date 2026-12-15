import hashlib
import hmac
import logging
import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from . import catalog, db, instances
from .config import BRAND

log = logging.getLogger("uvicorn.error")
router = APIRouter(prefix="/api")
sessions = set()


def digest(pw, salt):
    return hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def setup():
    if os.getenv("ADMIN_PASSWORD"):
        return
    if db.one("select 1 from settings where key='admin'"):
        return
    pw = secrets.token_urlsafe(12)
    salt = secrets.token_bytes(16)
    db.x("insert into settings(key, value) values('admin', ?)", salt.hex() + ":" + digest(pw, salt))
    log.info("admin password: %s", pw)


def check(pw):
    env = os.getenv("ADMIN_PASSWORD")
    if env:
        return hmac.compare_digest(pw.encode(), env.encode())
    row = db.one("select value from settings where key='admin'")
    salt, want = row["value"].split(":")
    return hmac.compare_digest(digest(pw, bytes.fromhex(salt)), want)


def authed(request: Request):
    if request.cookies.get("bench") not in sessions:
        raise HTTPException(401, "log in first")


@router.get("/brand")
def brand():
    return BRAND


@router.post("/login")
def login(body: dict, response: Response):
    if not check(str(body.get("password", ""))):
        raise HTTPException(401, "wrong password")
    token = secrets.token_urlsafe(32)
    sessions.add(token)
    response.set_cookie("bench", token, httponly=True, samesite="lax")
    return {"ok": True}


@router.post("/logout")
def logout(request: Request, response: Response):
    sessions.discard(request.cookies.get("bench"))
    response.delete_cookie("bench")
    return {"ok": True}


@router.get("/state", dependencies=[Depends(authed)])
def state():
    return {
        "brand": BRAND,
        "errors": catalog.ERRORS,
        "challenges": [
            {
                "id": c.id,
                "name": c.name,
                "category": c.category,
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


@router.post("/reload", dependencies=[Depends(authed)])
def reload():
    catalog.load()
    instances.build_all()
    return state()
