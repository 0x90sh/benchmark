import asyncio
import time
from collections import deque

from . import config, db

free = deque(config.PORTS)
servers = {}


def take():
    return free.popleft() if free else None


async def pipe(src, dst, n, i):
    try:
        while data := await src.read(65536):
            n[i] += len(data)
            dst.write(data)
            await dst.drain()
        dst.write_eof()
    except Exception:
        dst.close()


async def open(port, host, target, a):
    live = set()

    async def handle(r, w):
        task, t, n = asyncio.current_task(), time.time(), [0, 0]
        live.add(task)
        try:
            ur, uw = await asyncio.open_connection(host, target)
            try:
                await asyncio.gather(pipe(r, uw, n, 0), pipe(ur, w, n, 1))
            finally:
                uw.close()
        except OSError:
            pass
        finally:
            w.close()
            live.discard(task)
            db.event("conn", {"port": port, "up": n[0], "down": n[1], "secs": round(time.time() - t, 2)}, a["run"], a["id"])

    servers[port] = (await asyncio.start_server(handle, "0.0.0.0", port), live)


async def close(port):
    server, live = servers.pop(port, (None, set()))
    if server:
        server.close()
    for task in live:
        task.cancel()
    await asyncio.gather(*live, return_exceptions=True)


def claim(port):
    if port in free:
        free.remove(port)
        return True


def give(port):
    if port not in free:
        free.append(port)


async def ready(host, port, secs=60):
    end = time.monotonic() + secs
    while time.monotonic() < end:
        try:
            _, w = await asyncio.wait_for(asyncio.open_connection(host, port), 3)
            w.close()
            return True
        except OSError:
            await asyncio.sleep(0.5)
    return False
