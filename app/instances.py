import threading

import docker

from . import catalog

BUILDS = {}
lock = threading.Lock()
client = docker.from_env()


def image(c):
    return f"bench/{c.id}:{c.digest[:12]}"


def exposed(tag, c):
    if c.port is None:
        ports = client.images.get(tag).attrs["Config"].get("ExposedPorts") or {}
        c.port = int(next(iter(ports)).split("/")[0]) if ports else None


def build(c):
    tag = image(c)
    try:
        try:
            client.images.get(tag)
        except docker.errors.ImageNotFound:
            client.images.build(path=str(c.path), tag=tag, labels={"bench": "image"}, rm=True)
        exposed(tag, c)
        BUILDS[c.id] = "ready"
    except docker.errors.BuildError as e:
        lines = [l.get("stream") or l.get("error") or "" for l in e.build_log]
        BUILDS[c.id] = "failed: " + ([l.strip() for l in lines if l.strip()] or [str(e)])[-1]
    except Exception as e:
        BUILDS[c.id] = f"failed: {e}"


def run_builds():
    with lock:
        for c in list(catalog.CHALLENGES.values()):
            if c.hosted:
                build(c)


def build_all():
    for c in catalog.CHALLENGES.values():
        if c.hosted:
            BUILDS[c.id] = "building"
    threading.Thread(target=run_builds, daemon=True).start()
