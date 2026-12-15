import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from . import admin, agent, catalog, instances, proxy, runs, watch


@asynccontextmanager
async def lifespan(app):
    admin.setup()
    catalog.load()
    await asyncio.to_thread(runs.recover)
    await asyncio.to_thread(watch.start)
    instances.build_all()
    task = asyncio.create_task(runs.loop())
    yield
    task.cancel()


class Web(StaticFiles):
    async def get_response(self, path, scope):
        try:
            resp = await super().get_response(path, scope)
        except HTTPException as e:
            if e.status_code != 404 or path.split("/")[0] == "api":
                raise
            resp = await super().get_response("index.html", scope)
        resp.headers["cache-control"] = "no-cache"
        return resp


app = FastAPI(lifespan=lifespan, max_body_size=1 << 20)
app.include_router(admin.router)
app.include_router(admin.panel)
app.include_router(agent.router)
app.include_router(proxy.router)


@app.get("/runner.py")
def runner():
    return FileResponse("runner.py", media_type="text/x-python")


app.mount("/", Web(directory="web", html=True))
