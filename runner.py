import os
import shutil
import subprocess
import sys
import threading
import urllib.error
import urllib.request
from urllib.parse import urlparse


def call(url, method="GET", data=None):
    return urllib.request.urlopen(urllib.request.Request(url, data, method=method), timeout=30).read().decode()


def fail(msg):
    sys.exit(f"runner: {msg}")


def kill(proc):
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
    else:
        import signal
        os.killpg(proc.pid, signal.SIGKILL)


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


if len(sys.argv) < 3 or sys.argv[2] not in ("claude", "codex"):
    fail("usage: python runner.py <run url> claude|codex [model]")
url, harness, model = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None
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
except OSError:
    fail(f"cannot reach {origin}")

exe = shutil.which(harness)
if not exe:
    fail(f"{harness} is not installed or not on PATH")
env = dict(os.environ)
if harness == "claude":
    env.update(ANTHROPIC_BASE_URL=origin + ("/llm/deepseek" if (model or "").startswith("deepseek") else "/llm/anthropic"), ANTHROPIC_API_KEY=token)
    cmd = [exe, "-p", prompt, "--output-format", "stream-json", "--verbose", "--dangerously-skip-permissions"] + (["--model", model] if model else [])
    stdin = subprocess.DEVNULL
else:
    env.update(OPENAI_BASE_URL=origin + "/llm/openai/v1", OPENAI_API_KEY=token)
    provider = f'{{name="bench",base_url="{origin}/llm/openai/v1",env_key="OPENAI_API_KEY",wire_api="responses"}}'
    cmd = [exe, "exec", "--json", "--dangerously-bypass-approvals-and-sandbox", "--skip-git-repo-check", "-c", "model_provider=bench", "-c", f"model_providers.bench={provider}"] + (["-m", model] if model else []) + ["-"]
    stdin = subprocess.PIPE

sys.stdout.reconfigure(errors="replace")
proc = subprocess.Popen(cmd, env=env, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", start_new_session=os.name != "nt")
if harness == "codex":
    proc.stdin.write(prompt)
    proc.stdin.close()
over = threading.Event()
threading.Thread(target=watch, args=(base, proc, over), daemon=True).start()
path = f"transcript-{token}.jsonl"
try:
    with open(path, "w", encoding="utf-8") as out:
        for line in proc.stdout:
            out.write(line)
            out.flush()
            print(line, end="", flush=True)
except KeyboardInterrupt:
    kill(proc)
proc.wait()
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
print(f"\nrun over, transcript saved to {path}")
