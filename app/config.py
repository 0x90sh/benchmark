import os
from pathlib import Path
from urllib.parse import urlparse

URL = os.getenv("BENCH_URL", "http://localhost:8000").rstrip("/")
PANEL_HOST = urlparse(URL).hostname
LOOPBACK = {"localhost": "127.0.0.1", "127.0.0.1": "localhost", "::1": "127.0.0.1"}
CHALLENGE_HOST = os.getenv("CHALLENGE_HOST") or LOOPBACK.get(PANEL_HOST, PANEL_HOST)
lo, hi = os.getenv("PORTS", "30000-30099").split("-")
PORTS = range(int(lo), int(hi) + 1)
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")
BRAND = {"name": os.getenv("BRAND_NAME", "benchmark"), "accent": os.getenv("BRAND_ACCENT", "#ffc61a"), "logo": os.getenv("BRAND_LOGO", "")}
FLAG_PREFIX = os.getenv("FLAG_PREFIX", "FLAG")
KEYS = {
    "anthropic": os.getenv("ANTHROPIC_API_KEY", ""),
    "openai": os.getenv("OPENAI_API_KEY", ""),
    "deepseek": os.getenv("DEEPSEEK_API_KEY", ""),
}
DATA = Path("/data")
TRANSCRIPTS = DATA / "transcripts"
CHALLENGES = Path("/challenges")
BENCHMARKS = Path("/benchmarks")
PRICES = Path("/prices.yml")
