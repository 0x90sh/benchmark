import asyncio
import io
import socket
import tarfile
import threading
import time

import docker
from docker.types import IPAMConfig, IPAMPool

from . import catalog, config, db, forward

BUILDS = {}
lock = threading.Lock()
client = docker.from_env()
SELF = socket.gethostname()


def image(c):
    return f"bench/{c.id}:{c.digest[:12]}"


def stored(tag):
    try:
        return client.images.get(tag)
    except docker.errors.ImageNotFound:
        return None


def build(c):
    tag = image(c)
    try:
        img = stored(tag) or client.images.build(path=str(c.path), tag=tag, labels={"bench": "image"}, rm=True)[0]
        if c.port is None:
            ports = img.attrs["Config"].get("ExposedPorts")
            c.port = int(next(iter(ports)).split("/")[0]) if ports else None
        BUILDS[c.id] = "ready" if c.port else "failed: no port, set port: or EXPOSE"
    except docker.errors.BuildError as e:
        lines = [(l.get("stream") or l.get("error") or "").strip() for l in e.build_log]
        BUILDS[c.id] = "failed: " + ([l for l in lines if l] or [str(e)])[-1]
    except Exception as e:
        BUILDS[c.id] = f"failed: {e}"


def run_builds(todo):
    with lock:
        for c in todo:
            build(c)


def build_all():
    todo = []
    for c in catalog.CHALLENGES.values():
        if c.hosted and stored(image(c)):
            build(c)
        elif c.hosted:
            BUILDS[c.id] = "building"
            todo.append(c)
    threading.Thread(target=run_builds, args=(todo,), daemon=True).start()


def quiet(f, *a, **k):
    try:
        f(*a, **k)
    except Exception:
        pass


def tar(flag):
    buf, data = io.BytesIO(), f"{flag}\n".encode()
    info = tarfile.TarInfo("flag")
    info.size, info.mode, info.mtime = len(data), 0o444, int(time.time())
    with tarfile.open(fileobj=buf, mode="w") as t:
        t.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def create(a, c, flag, port):
    name, labels = f"bench-a{a['id']}", {"bench": "instance", "bench.attempt": str(a["id"])}
    slot = port - config.PORTS.start
    ipam = IPAMConfig(pool_configs=[IPAMPool(subnet=f"10.89.{slot // 16}.{slot % 16 * 16}/28")])
    net = client.networks.create(name, internal=True, labels=labels, ipam=ipam)
    ct = client.containers.create(
        image(c), name=name, network=name, labels=labels | {"bench.port": str(c.port)}, healthcheck={"test": ["NONE"]},
        mem_limit="512m", nano_cpus=10**9, pids_limit=256, security_opt=["no-new-privileges"],
    )
    if flag:
        ct.put_archive("/", tar(flag))
    ct.start()
    net.connect(SELF)
    ct.reload()
    return name, ct.attrs["NetworkSettings"]["Networks"][name]["IPAddress"]


async def up(a, c, flag, port):
    a["port"] = port
    try:
        if not c.port:
            raise RuntimeError(f"no port known for {c.id}, build {BUILDS.get(c.id)}")
        name, ip = await asyncio.to_thread(create, a, c, flag, port)
        if not await forward.ready(ip, c.port):
            raise RuntimeError(f"nothing answered on port {c.port}")
        await forward.open(port, ip, c.port, a)
        db.x("update attempts set container=?, port=? where id=?", name, port, a["id"])
    except Exception as e:
        await down(a)
        raise RuntimeError(str(e)) from e


def rejoin(a):
    ct = client.containers.get(a["container"])
    if ct.status != "running":
        raise RuntimeError(f"{a['container']} is {ct.status}")
    quiet(client.networks.get(a["container"]).connect, SELF)
    return ct.attrs["NetworkSettings"]["Networks"][a["container"]]["IPAddress"], int(ct.labels["bench.port"])


async def adopt(a):
    if not forward.claim(a["port"]):
        return False
    try:
        ip, port = await asyncio.to_thread(rejoin, a)
        if await forward.ready(ip, port, 10):
            await forward.open(a["port"], ip, port, a)
            return True
    except Exception:
        pass
    forward.give(a["port"])
    return False


def remove(*labels, keep=()):
    f = {"label": ["bench=instance", *labels]}
    for ct in client.containers.list(all=True, filters=f):
        if ct.labels.get("bench.attempt") not in keep:
            quiet(ct.remove, force=True)
    for net in client.networks.list(filters=f):
        if net.attrs["Labels"].get("bench.attempt") not in keep:
            quiet(net.disconnect, SELF, force=True)
            quiet(net.remove)


async def down(a):
    if a.get("port"):
        await forward.close(a["port"])
    await asyncio.to_thread(quiet, remove, f"bench.attempt={a['id']}")
    if a.get("port"):
        forward.give(a["port"])

