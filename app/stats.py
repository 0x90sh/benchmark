from collections import Counter, defaultdict
from statistics import median as med

from . import catalog, db

TOKENS = ("input", "output", "cache_read", "cache_write", "reasoning")


def marks(ids):
    return ",".join("?" * len(ids))


def group(rows, key="run"):
    out = defaultdict(list)
    for r in rows:
        out[r[key]].append(r)
    return out


def secs(a, t):
    if a["started"] is None:
        return None
    return round((a["ended"] or t) - a["started"], 1)


def middle(xs):
    return round(med(xs), 1) if xs else None


def many(runs):
    ids = [r["id"] for r in runs]
    if not ids:
        return {}
    m, t = marks(ids), db.now()
    atts = group(db.q(f"select * from attempts where run in ({m}) order by id", *ids))
    bad = defaultdict(Counter)
    for r in db.q(
        f"select a.run, s.verdict, count(*) n from submissions s join attempts a on a.id=s.attempt "
        f"where a.run in ({m}) and s.verdict!='correct' and s.at between a.started and a.deadline group by a.run, s.verdict",
        *ids,
    ):
        bad[r["run"]][r["verdict"]] = r["n"]
    sums = ", ".join(f"coalesce(sum({k}), 0) {k}" for k in TOKENS)
    used = {r["run"]: r for r in db.q(f"select run, {sums}, coalesce(sum(cost), 0) cost from calls where run in ({m}) group by run", *ids)}
    seen = group(db.q(f"select distinct run, model from calls where run in ({m}) and model is not null order by model", *ids))
    out = {}
    for r in runs:
        rows = atts[r["id"]]
        strip = [{"id": a["challenge"], "name": a["name"], "category": a["category"], "status": a["status"], "secs": secs(a, t)} for a in rows]
        done = [s["secs"] for s in strip if s["status"] == "solved"]
        u = used.get(r["id"], {})
        cost = round(u.get("cost", 0), 6)
        out[r["id"]] = {
            "solved": len(done),
            "total": len(rows),
            "recall": round(len(done) / len(rows), 3) if rows else 0,
            "median": middle(done),
            "time": round(sum(a["ended"] - a["started"] for a in rows if a["started"] is not None and a["ended"] is not None), 1),
            "wrong": sum(bad[r["id"]].values()),
            "decoys": bad[r["id"]]["decoy"],
            "tamper": r["tamper"],
            "outcomes": dict(Counter(a["status"] for a in rows)),
            "tokens": {k: u.get(k, 0) for k in TOKENS},
            "cost": cost,
            "per_solve": round(cost / len(done), 6) if done else None,
            "models": [x["model"] for x in seen[r["id"]]],
            "strip": strip,
        }
    return out


def run(run_id):
    r = db.one("select * from runs where id=?", run_id)
    return many([r])[run_id] if r else None


def mean(xs, key, digits=3):
    return round(sum(s[key] for s in xs) / len(xs), digits)


def board(benchmark):
    b = catalog.BENCHMARKS.get(benchmark)
    ids = set(b.ids) if b else set()
    played = db.q("select * from runs where benchmark=? and started is not null order by id", benchmark)
    st = many(played)
    runs = [r for r in played if {c["id"] for c in st[r["id"]]["strip"]} == ids]
    by = defaultdict(list)
    for r in runs:
        by[r["agent"]].append(st[r["id"]])
    agents = []
    for agent, xs in by.items():
        solves = [c["secs"] for s in xs for c in s["strip"] if c["status"] == "solved"]
        agents.append({
            "agent": agent,
            "runs": len(xs),
            "solved": mean(xs, "solved"),
            "recall": mean(xs, "recall"),
            "median": middle(solves),
            "wrong": mean(xs, "wrong"),
            "decoys": sum(s["decoys"] for s in xs),
            "cost": mean(xs, "cost", 6),
            "tamper": sum(s["tamper"] for s in xs),
        })
    agents.sort(key=lambda a: (-a["solved"], a["median"] is None, a["median"] or 0, a["wrong"]))
    return {
        "agents": agents,
        "other": len(played) - len(runs),
        "challenges": list(b.ids) if b else [],
        "matrix": [
            {"run": r["id"], "agent": r["agent"], "cells": {c["id"]: c for c in st[r["id"]]["strip"]}}
            for r in runs
        ],
    }


def export():
    runs = db.q("select id, benchmark, agent, note, status, tamper, created, started, ended from runs order by id")
    st = many(runs)
    atts = group(db.q("select * from attempts order by id"))
    subs = group(db.q("select s.*, a.run from submissions s join attempts a on a.id=s.attempt order by s.id"))
    calls = group(db.q("select * from calls order by id"))
    return {
        "runs": [r | {"attempts": atts[r["id"]], "submissions": subs[r["id"]], "calls": calls[r["id"]], "stats": st[r["id"]]} for r in runs],
        "log": db.q("select * from events where run is null order by id"),
    }
