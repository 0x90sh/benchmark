import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import admin, agent, catalog, instances, proxy, runs, watch


@asynccontextmanager
async def lifespan(app):
    admin.setup()
    catalog.load()
    await asyncio.to_thread(instances.reconcile)
    await asyncio.to_thread(watch.start)
    instances.build_all()
    task = asyncio.create_task(runs.loop())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.include_router(admin.router)
app.include_router(agent.router)
app.include_router(proxy.router)
app.mount("/", StaticFiles(directory="web", html=True))
