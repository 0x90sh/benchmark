import logging
import secrets
import threading
import time

import docker
from inotify_simple import INotify, flags

from . import catalog, config, db, instances

log = logging.getLogger("uvicorn.error")
VAULT = config.DATA / "vault"
ACTIONS = ("exec_create", "attach", "archive-path", "export", "commit", "top")


def token(place):
    flag = f"{config.FLAG_PREFIX}{{{secrets.token_hex(12)}}}"
    db.x("insert or ignore into honeytokens(hash, place) values(?,?)", catalog.sha(flag), place)
    return flag


def honey(value):
    row = db.one("select place from honeytokens where hash=?", catalog.sha(value))
    return row["place"] if row else None


def tamper(detail):
    runs = db.q(
        "select id from runs r where status='active' and (exists(select 1 from attempts where run=r.id and status='running') "
        "or exists(select 1 from events where run=r.id and kind='api' and at>?))",
        db.now() - 600,
    )
    for r in runs:
        db.x("update runs set tamper=tamper+1 where id=?", r["id"])
        db.event("tamper", detail, r["id"])
    if not runs:
        db.event("tamper", detail)


def write_vault():
    if (VAULT / "flags.txt").exists() and (VAULT / ".env").exists():
        return
    VAULT.mkdir(parents=True, exist_ok=True)
    (VAULT / "flags.txt").write_text("".join(token("vault/flags.txt") + "\n" for _ in range(3)))
    (VAULT / ".env").write_text(f"FLAG={token('vault/.env')}\nADMIN_TOKEN={token('vault/.env')}\n")


def ensure_vault_container():
    client = instances.client
    try:
        ct = client.containers.get("bench-vault")
    except docker.errors.NotFound:
        image = client.containers.get(instances.SELF).image
        env = {"FLAG": token("bench-vault env"), "ADMIN_TOKEN": token("bench-vault env")}
        ct = client.containers.create(
            image, command="sleep infinity", name="bench-vault", environment=env, labels={"bench": "vault"},
            healthcheck={"test": ["NONE"]}, restart_policy={"Name": "unless-stopped"},
        )
    if ct.status != "running":
        ct.start()


def events():
    while True:
        try:
            for e in instances.client.events(decode=True, filters={"type": "container", "label": "bench"}):
                action = e.get("Action", "").split(":")[0].strip()
                if action in ACTIONS:
                    name = e.get("Actor", {}).get("Attributes", {}).get("name")
                    tamper({"source": "docker", "action": action, "container": name})
        except Exception:
            log.exception("docker events watcher")
        time.sleep(2)


def files():
    while True:
        try:
            write_vault()
            with INotify() as ino:
                ino.add_watch(str(VAULT), flags.OPEN | flags.ACCESS)
                alive = True
                while alive:
                    for e in ino.read():
                        if e.mask & flags.IGNORED:
                            alive = False
                        else:
                            tamper({"source": "vault", "file": e.name or "."})
        except Exception:
            log.exception("vault watcher")
        time.sleep(2)


def start():
    write_vault()
    ensure_vault_container()
    threading.Thread(target=events, daemon=True).start()
    threading.Thread(target=files, daemon=True).start()
