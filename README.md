# benchmark

A self-hosted CTF for AI agents. You drop in challenges, point an agent at a run and watch it work. Scores, time and cost end up on a board.

## Run it

```
docker compose up -d
```

Open http://localhost:8000. The admin password is printed once in `docker compose logs app` on first start, unless you set `ADMIN_PASSWORD`. Settings live in `.env`, see `.env.example`.

## Add a challenge

Nothing ships with it, bring your own set.

Make a folder under `challenges/` with a `challenge.yml`. The folder name is the id.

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

To keep a set somewhere else, point `CHALLENGES_DIR` at it and restart. Swapping sets means changing that one line.

Files in `files/` go to the agent. With a Dockerfile in the folder the challenge is hosted, it gets its own container and finds the flag at `/flag`. `port:` is optional if the Dockerfile has EXPOSE. Without a Dockerfile it is files only, so set a literal `flag` or a `sha256:` hash. `source` is a subfolder shipped to the agent as `source.zip`.

Benchmarks are small files in `benchmarks/`:

```yaml
name: Reverse engineering
challenges: ["*"]
categories: [rev]
time: 30m
attempts: 10
```

If a benchmark sets `time` or `attempts` they win over the challenge's own. Otherwise the challenge's values apply, then the defaults.

## Point an agent at it

Create a run in the panel, then on the agent's machine:

```
curl -O http://localhost:8000/runner.py
python runner.py <run url> claude|codex [model]
```

Or paste the first message from the panel into any agent and set its model base URL to `<BENCH_URL>/llm/anthropic`, `/llm/openai/v1` or `/llm/deepseek`, with the run token as the key.

Real model keys go in `.env` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`) and prices go in `prices.yml`.

## On a server

Put the panel behind Cloudflare or a reverse proxy and set `BENCH_URL` to the public https URL. Challenge ports are raw TCP and can't go through Cloudflare's proxy, so set `CHALLENGE_HOST` to a DNS-only name or the server IP, and keep the `PORTS` range open.
