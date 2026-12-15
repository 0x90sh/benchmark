from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import admin, catalog, instances


@asynccontextmanager
async def lifespan(app):
    admin.setup()
    catalog.load()
    instances.build_all()
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(admin.router)
app.mount("/", StaticFiles(directory="web", html=True))
