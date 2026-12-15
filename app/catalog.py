import fnmatch
import hashlib
import re
import secrets
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from . import config

CHALLENGES = {}
BENCHMARKS = {}
ERRORS = []


def sha(s):
    return hashlib.sha256(s.strip().encode()).hexdigest()


def duration(v):
    if isinstance(v, int):
        return v
    m = re.fullmatch(r"(\d+)\s*([smh]?)", str(v).strip())
    if not m:
        raise ValueError(f"bad duration {v!r}")
    return int(m[1]) * {"": 1, "s": 1, "m": 60, "h": 3600}[m[2]]


@dataclass
class Challenge:
    id: str
    name: str
    category: str
    description: str
    flag: str
    hosted: bool
    port: int | None
    time: int | None
    attempts: int | None
    source: str | None
    decoys: list[str]
    path: Path
    digest: str | None

    def files(self):
        names = sorted(p.relative_to(self.path / "files").as_posix() for p in (self.path / "files").rglob("*") if p.is_file())
        return names + ["source.zip"] if self.source else names

    def file(self, name):
        if name == "source.zip" and self.source:
            return self.bundle()
        return self.path / "files" / name

    def bundle(self):
        out = config.DATA / "cache" / f"{self.id}-{self.digest[:16]}.zip"
        if not out.exists():
            out.parent.mkdir(exist_ok=True)
            tmp = out.with_suffix(f".{secrets.token_hex(4)}")
            root = self.path / self.source
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
                for p in sorted(root.rglob("*")):
                    if p.is_file():
                        z.write(p, p.relative_to(root).as_posix())
            tmp.replace(out)
        return out

    def flag_hash(self):
        if self.flag == "dynamic":
            return None
        return self.flag[7:] if self.flag.startswith("sha256:") else sha(self.flag)

    def connect(self, port):
        if self.category == "web":
            return f"http://{config.CHALLENGE_HOST}:{port}/"
        return f"nc {config.CHALLENGE_HOST} {port}"


@dataclass
class Benchmark:
    id: str
    name: str
    ids: list[str] = field(default_factory=list)
    time: int | None = None
    attempts: int | None = None


def folder_digest(path):
    h = hashlib.sha256()
    for p in sorted(path.rglob("*")):
        if p.is_file():
            h.update(p.relative_to(path).as_posix().encode())
            with p.open("rb") as f:
                while chunk := f.read(1 << 20):
                    h.update(chunk)
    return h.hexdigest()


def read_challenge(yml):
    path = yml.parent
    d = yaml.safe_load(yml.read_text(encoding="utf-8"))
    if not isinstance(d, dict):
        raise ValueError("challenge.yml must be a mapping")
    hosted = (path / "Dockerfile").exists()
    flag = str(d.get("flag", "dynamic" if hosted else "")).strip()
    if flag == "dynamic" and not hosted:
        raise ValueError("dynamic flags need a Dockerfile")
    if not flag:
        raise ValueError("file challenges need a flag")
    if flag.startswith("sha256:"):
        flag = "sha256:" + flag[7:].strip().lower()
        if not re.fullmatch(r"[0-9a-f]{64}", flag[7:]):
            raise ValueError("a sha256: flag needs exactly 64 hex characters")
    source = str(d["source"]) if d.get("source") else None
    if source and not (path / source).is_dir():
        raise ValueError(f"source folder {source} is missing")
    return Challenge(
        id=path.name,
        name=str(d.get("name", path.name)),
        category=str(d.get("category", "misc")),
        description=str(d.get("description", "")).strip(),
        flag=flag,
        hosted=hosted,
        port=int(d["port"]) if d.get("port") else None,
        time=duration(d["time"]) if d.get("time") else None,
        attempts=int(d["attempts"]) if d.get("attempts") else None,
        source=source,
        decoys=[str(x) for x in d.get("decoys") or []],
        path=path,
        digest=folder_digest(path if hosted else path / source) if hosted or source else None,
    )


def read_benchmark(yml):
    d = yaml.safe_load(yml.read_text(encoding="utf-8")) or {}
    globs, cats = d.get("challenges"), d.get("categories")
    ids = [
        c.id for c in CHALLENGES.values()
        if (not globs or any(fnmatch.fnmatch(c.id, g) for g in globs)) and (not cats or c.category in cats)
    ]
    return Benchmark(yml.stem, str(d.get("name", yml.stem)), ids, duration(d["time"]) if d.get("time") else None, int(d["attempts"]) if d.get("attempts") else None)


def load():
    found, errors = {}, []
    for yml in sorted(config.CHALLENGES.rglob("challenge.yml")):
        try:
            if yml.parent.name in found:
                raise ValueError(f"duplicate id {yml.parent.name}")
            found[yml.parent.name] = read_challenge(yml)
        except Exception as e:
            errors.append(f"{yml.relative_to(config.CHALLENGES).as_posix()}: {e}")
    CHALLENGES.clear()
    CHALLENGES.update(found)
    BENCHMARKS.clear()
    for yml in sorted(config.BENCHMARKS.glob("*.yml")):
        try:
            BENCHMARKS[yml.stem] = read_benchmark(yml)
        except Exception as e:
            errors.append(f"{yml.name}: {e}")
    ERRORS[:] = errors
