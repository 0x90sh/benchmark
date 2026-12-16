import ctypes
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import urllib.error
import urllib.request
from urllib.parse import urlparse

PRIVATE = re.compile(r"(ANTHROPIC|CLAUDE|CCR|OPENAI|CODEX|DEEPSEEK|GEMINI|GOOGLE|GCLOUD|CLOUDSDK|CLOUD_ML|VERTEX|AWS|AZURE)_|.*(KEY|TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIALS)$", re.I)
NEEDED = {"CLAUDE_CONFIG_DIR", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_USE_POWERSHELL_TOOL", "CODEX_HOME"}


def call(url, method="GET", data=None):
    return urllib.request.urlopen(urllib.request.Request(url, data, {"x-bench-runner": "1"}, method=method), timeout=30).read().decode()


def fail(msg):
    sys.exit(f"runner: {msg}")


def kill(proc):
    try:
        if os.name != "nt":
            os.killpg(proc.pid, signal.SIGKILL)
        elif not (proc.job and ctypes.windll.kernel32.TerminateJobObject(proc.job, 1)):
            proc.kill()
    except OSError:
        pass


def watch(base, proc, over):
    while proc.poll() is None:
        try:
            call(base + "info")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                over.set()
                kill(proc)
                return
        except OSError:
            pass
        if over.wait(5):
            return


def pump(proc, out):
    for line in proc.stdout:
        out.write(line)
        out.flush()
        print(line, end="", flush=True)


args = [a for a in sys.argv[1:] if a != "--keys"]
keys = len(args) < len(sys.argv) - 1
if len(args) < 2 or args[1] not in ("claude", "codex"):
    fail("usage: runner.py <run url> claude|codex [model] [--keys]")
url, harness, model = args[0], args[1], args[2] if len(args) > 2 else None
u = urlparse(url)
parts = u.path.strip("/").split("/")
if u.scheme not in ("http", "https") or not u.netloc or len(parts) < 2 or parts[-2] != "r":
    fail("the run url should look like http://host:8000/r/<token>/")
origin, token = f"{u.scheme}://{u.netloc}", parts[-1]
base = f"{origin}/r/{token}/"
try:
    prompt = call(base + "prompt")
except urllib.error.HTTPError:
    fail("this run is unknown or already finished")
except OSError as e:
    fail(f"cannot reach {origin}, {getattr(e, 'reason', e)}")

exe = shutil.which(harness)
if not exe:
    fail(f"{harness} is not installed or not on PATH")
env = {k: v for k, v in os.environ.items() if k in NEEDED or not PRIVATE.match(k)}
if harness == "claude":
    if keys:
        route = "/llm/deepseek" if (model or "").startswith("deepseek") else "/llm/anthropic"
        env.update(ANTHROPIC_BASE_URL=origin + route, ANTHROPIC_API_KEY=token)
    else:
        env["ANTHROPIC_BASE_URL"] = base + "llm/anthropic"
    cmd = [exe, "-p", "--output-format", "stream-json", "--verbose", "--dangerously-skip-permissions"]
    cmd += ["--model", model] if model else []
else:
    auth = f'base_url="{base}llm/openai/v1",requires_openai_auth=true'
    if keys:
        env.update(OPENAI_BASE_URL=origin + "/llm/openai/v1", OPENAI_API_KEY=token)
        auth = f'base_url="{origin}/llm/openai/v1",env_key="OPENAI_API_KEY"'
    provider = f'{{name="bench",{auth},wire_api="responses"}}'
    cmd = [exe, "exec", "--json", "--dangerously-bypass-approvals-and-sandbox", "--skip-git-repo-check"]
    cmd += ["-c", "model_provider=bench", "-c", f"model_providers.bench={provider}"]
    cmd += ["-m", model] if model else []
    cmd += ["-"]

sys.stdout.reconfigure(errors="replace")
if os.name != "nt":
    for s in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, signal.default_int_handler)
proc = subprocess.Popen(
    cmd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
    text=True, encoding="utf-8", errors="replace", start_new_session=os.name != "nt",
)
if os.name == "nt":
    k32 = ctypes.windll.kernel32
    k32.CreateJobObjectW.restype = ctypes.c_void_p
    k32.AssignProcessToJobObject.argtypes = k32.TerminateJobObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    proc.job = k32.CreateJobObjectW(None, None)
    if proc.job and not k32.AssignProcessToJobObject(proc.job, int(proc._handle)):
        proc.job = None
try:
    proc.stdin.write(prompt)
    proc.stdin.close()
except OSError:
    pass
over = threading.Event()
threading.Thread(target=watch, args=(base, proc, over), daemon=True).start()
path = f"transcript-{token}.jsonl"
out = open(path, "w", encoding="utf-8")
reader = threading.Thread(target=pump, args=(proc, out), daemon=True)
reader.start()
try:
    proc.wait()
except KeyboardInterrupt:
    pass
kill(proc)
reader.join(5)
out.close()
if not over.is_set():
    over.set()
    try:
        call(base + "finish", "POST", b"")
    except OSError:
        pass
try:
    call(base + "transcript", "POST", open(path, "rb").read())
except OSError:
    fail("could not upload the transcript")
print("\nrun over, transcript saved")
