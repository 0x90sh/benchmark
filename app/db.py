import json
import sqlite3
import threading
import time

from .config import DATA

DATA.mkdir(parents=True, exist_ok=True)
lock = threading.Lock()
version = 0
con = sqlite3.connect(DATA / "bench.db", check_same_thread=False, isolation_level=None)
con.row_factory = lambda cur, row: {c[0]: v for c, v in zip(cur.description, row)}
con.execute("pragma journal_mode=wal")
con.execute("pragma synchronous=normal")
con.executescript("""
create table if not exists runs(id integer primary key, token text unique, benchmark text, agent text, note text, status text, tamper int default 0, created real, started real, ended real);
create table if not exists attempts(id integer primary key, run int, challenge text, name text, category text, kind text, time int, max_attempts int, status text, flag text, decoys text, port int, container text, started real, ended real, deadline real);
create table if not exists submissions(id integer primary key, attempt int, value text, verdict text, at real);
create table if not exists calls(id integer primary key, run int, attempt int, provider text, model text, input int, output int, cache_read int, cache_write int, reasoning int, cost real, ms int, ttft int, status int, at real);
create table if not exists events(id integer primary key, run int, attempt int, kind text, detail text, at real);
create table if not exists honeytokens(hash text primary key, place text);
create table if not exists settings(key text primary key, value text);
create index if not exists events_run on events(run);
create index if not exists attempts_run on attempts(run);
create index if not exists submissions_attempt on submissions(attempt);
create index if not exists calls_run on calls(run);
""")


def now():
    return time.time()


def q(sql, *a):
    global version
    with lock:
        version += not sql.startswith("select")
        return con.execute(sql, a).fetchall()


def one(sql, *a):
    rows = q(sql, *a)
    return rows[0] if rows else None


def x(sql, *a):
    global version
    with lock:
        version += 1
        return con.execute(sql, a).lastrowid


def event(kind, detail, run=None, attempt=None):
    x("insert into events(run, attempt, kind, detail, at) values(?,?,?,?,?)", run, attempt, kind, json.dumps(detail), now())
