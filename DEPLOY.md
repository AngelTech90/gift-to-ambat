# Fly.io Deployment Guide

This guide walks you through deploying the `gift-to-ambat` full‑stack app to Fly.io with a 1 GB persistent SQLite volume.

## Prerequisites

- **Fly CLI** installed (`flyctl`). If you don’t have it yet, install it now:

  ```sh
  # macOS / Linux
  curl -L https://fly.io/install.sh | sh

  # Windows (PowerShell)
  pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"
  ```

- A **Fly.io account**. Authenticate for the first time:

  ```sh
  fly auth login        # opens a browser
  # or: fly auth signup # create a new free account
  ```

  If you already have a `FLY_API_TOKEN` in your environment (CI, etc.) you can skip this step.

## 1. Build the lockfile (first‑time only)

On your local machine, inside the project directory, run Bun’s install once to generate `bun.lockb`:

```sh
cd /path/to/gift-to-ambat
bun install
# This creates bun.lockb so the CI/Docker build (--frozen-lockfile) can find it.
```

> **Note:** The Dockerfile uses `bun install --frozen-lockfile`, so the lockfile must exist before the image builds.

## 2. Create the Fly app and the persistent volume

These three commands set up the app, a 1 GB volume, and the mount point defined in `fly.toml`.

```sh
# a) Create the app (the name comes from fly.toml: gift-to-ambat)
fly apps create gift-to-ambat

# b) Create a 1 GB volume named "app_storage" in the same region as your primary_region (bos)
fly volumes create app_storage --size 1 --region bos

# c) The app will now deploy with /data mounted at that volume path.
```

## 3. Deploy the image

```sh
fly deploy
```

This reads your `Dockerfile` and `fly.toml`, builds the image, creates machines, and mounts the `app_storage` volume at `/data`.

## 4. Verify it’s running

```sh
fly status          # shows Machines and their state
fly logs            # recent logs (useful for first‑run debugging)
fly apps open       # opens the live URL in your browser
```

The app will be reachable at `https://gift-to-ambat.fly.dev` (or whatever region‑specific URL Fly assigns).

## 5. Optional: scale to one machine (if you want the free‑tier behaviour)

```sh
fly scale count 1
```

With `auto_stop_machines = "suspend"` in `fly.toml`, the machine will pause after ~5 minutes of inactivity and resume on the next request. The volume persists across suspend/resume cycles.

## 6. Adding secrets (if you need API keys, etc.)

```sh
fly secrets set SOME_KEY=value
```

Never commit secrets to source control; use Fly secrets or a `.env` file that you **do not** push.

## 7. Development quick‑run (local, no Fly)

```sh
bun install          # generate lockfile if missing
bun run dev          # starts the Bun dev server with hot‑reload at http://localhost:3000
```

---

## File Overview

| Path | Purpose |
|------|---------|
| `Dockerfile` | Multi‑stage build: installs Bun, builds React + Three.js → `./dist`, compiles the backend TypeScript AOT → `./dist/server`, creates `/data` for SQLite. |
| `fly.toml` | Fly.io app config: internal port 3000, auto‑suspend, 1 GB volume mount at `/data`, env vars `NODE_ENV=production` and `DB_PATH=/data/app.db`. |
| `src/backend/server.ts` | AOT‑compiled Bun server that serves the React SPA, a few JSON API routes (`/api/health`, `/api/visits`, `/api/visit`), and static assets from `./dist`. Database path defaults to `/data/app.db` in production. |
| `src/backend/db.ts` | Opens a `bun:sqlite` database. In production (NODE_ENV=production) the default path is `/data/app.db`; you can override with `DB_PATH` env. |
| `src/frontend/App.tsx` | React component rendering a Three.js rotating box. |
| `src/frontend/index.tsx` | Entry point that creates a React root at `#root`. |
| `index.html` | SPA HTML shell placed at the project root; copied into `./dist` during the build stage. |
| `package.json` | Defines `bun` scripts: `build:frontend`, `build:backend`, `build`, `start`. |
| `tsconfig.json` | TypeScript config targeting ES2022 with React JSX. |
| `.dockerignore` / `.gitignore` | Excludes `node_modules`, `dist`, lockfiles, env, DB files from git/images. |

## How the SQLite volume works

- `fly volumes create app_storage --size 1 --region bos` provisions a 1 GB network‑backed directory.
- `fly.toml [[mounts]] source="app_storage" destination="/data"` attaches it to every machine.
- The backend opens `process.env.DB_PATH ?? (process.env.NODE_ENV === "production" ? "/data/app.db" : "./app.db")`. In production that resolves to `/data/app.db`.
- The file **persists** across `fly deploy`, machine restarts, and suspend/resume cycles because it lives on the volume, not the ephemeral container filesystem.

## TL;DR — All commands in order

```sh
# 0. (If first time) install deps & lockfile
cd /path/to/gift-to-ambat && bun install

# 1. Authenticate
fly auth login        # or: fly auth signup

# 2. Create app + 1 GB volume
fly apps create gift-to-ambat
fly volumes create app_storage --size 1 --region bos

# 3. Deploy
fly deploy

# 4. Open the live URL
fly apps open
```

Enjoy your full‑stack TypeScript + React + Three.js + SQLite app on Fly.io!