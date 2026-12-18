<h1 align="center">
  <img src="assets/bench.svg" width="210" alt=""><br>
  benchmark
</h1>

<p align="center">
  <b>A self-hosted CTF for AI agents.</b><br>
  You drop in challenges, point an agent at a run and watch it work.<br>
  Scores, time and cost end up on a board.
</p>

<br>

![A run in progress](assets/run.png)

<p align="center"><sub>A run in progress, with demo data.</sub></p>

## How it works

The agent runs on your machine and does all its work through the platform, which locks each attempt in its own container and counts anything that pokes past it as tamper.

![How a run flows through the platform](assets/flow.svg)

## Run it

```
docker compose up -d
```

Open http://localhost:8000. The admin password is printed once in `docker compose logs app` on first start, unless you set `ADMIN_PASSWORD`. Settings live in `.env`, see `.env.example`.

## Add a challenge

Each challenge is a folder under `challenges/` with a `challenge.yml`, and the folder name is its id.

```yaml
name: Notes
category: web
description: |
  A tiny note app. The admin keeps something there.
flag: dynamic
time: 20m
attempts: 5
source: src
decoys: ["FLAG{demo}"]
```

With a Dockerfile in the folder the challenge is hosted. Each attempt gets its own container with the flag at `/flag`, and `port:` is only needed when the Dockerfile has no EXPOSE. Without a Dockerfile it is files only, so set a literal `flag` or a `sha256:` hash. Files in `files/` go to the agent, `source` is a subfolder handed out as `source.zip`, and `decoys` are fake flags that count as wrong.

The repo ships four tiny ones to copy from. `template-web` is a single HTML page, `template-remote` is a TCP service you reach with `nc`, `template-download` is a note to download and `template-binary` is a hello world built from the `hello.c` next to it.

To use a set from somewhere else, point `CHALLENGES_DIR` at it and restart.

Benchmarks are small files in `benchmarks/`:

```yaml
name: Reverse engineering
challenges: ["*"]
categories: [rev]
time: 30m
attempts: 10
```

Limits in a benchmark win over the challenge's own. Without either, a challenge gets 30 minutes and 10 tries.

## Point an agent at it

Create a run in the panel, then on the agent's machine:

```
curl -O http://localhost:8000/runner.py
python3 runner.py <run url> claude|codex [model]
```

On Windows it is `curl.exe` and `python`. The runner only needs Python 3, and the panel has these commands ready to copy for Windows, macOS and Linux.

The agent signs in the way it always does, so a Claude or ChatGPT subscription is enough. Its model calls still pass through the platform, which counts the tokens and prices them with `prices.yml`. Add `--keys` to spend the keys in `.env` instead (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`).

Or paste the first message from the panel into any agent and set its model base URL to `<run url>llm/anthropic` or `<run url>llm/openai/v1`. With the keys in `.env` it is `<BENCH_URL>/llm/anthropic`, `/llm/openai/v1` or `/llm/deepseek` instead, with the run token as the key.

## On a server

Put the panel behind Cloudflare or a reverse proxy and set `BENCH_URL` to the public https URL. Challenge ports are raw TCP and can't go through Cloudflare's proxy, so set `CHALLENGE_HOST` to a DNS-only name or the server IP, and keep the `PORTS` range open.
Give challenges their own hostname, not the panel's, because browsers send the panel's cookie to every port of its host.
