# Rehearsing a teammate's first Local Canvas setup

Approved 2026-12-09. A small change: a rehearsal procedure, and one fix to `setup`.

## Intent

See for real what a new teammate goes through the first time they run `scripts/local-canvas.sh setup` and `start`, on a Mac that already has a working Local Canvas, without harming that Canvas. Problems found on the way get fixed.

The first one is already known: `setup` accepted `/Volumes/CanvasDev2/canvas-lms` as the folder, asked "Start now?", and only then failed with `mkdir: /Volumes/CanvasDev2: Permission denied`. Only macOS creates folders directly in `/Volumes` (one per attached drive or disk image).

## Approaches

1. **`check` command, interactive.** Asks `setup`'s questions in the same order and answers each step with "would …". Changes nothing, but never shows what really happens.
2. **`check` command, report only.** Lists each step and what `setup` would do. Quick, but walks through no prompts, so a mistyped folder goes unnoticed.
3. **A real install from scratch, kept apart from the current Canvas.** Picked: the truest rehearsal. Costs about an hour and Docker disk space, and needs care so the two Canvases don't share anything that matters.

## The rehearsal (approach 3)

1. Stop the current Canvas: close its `start` window, then `scripts/local-canvas.sh stop`. Both Canvases would claim `canvas.docker`, ngrok and 8 GB of memory, so only one runs at a time.
2. In one terminal: `export CUE_LOCAL_CANVAS_SETTINGS=~/.config/cue/local-canvas-fresh.conf`. The script then behaves as if it had never run on this Mac. Every command of the rehearsal (`setup`, `start`, `stop`, `local-canvas-seed.sh`) runs in that terminal.
3. Move `seed/local-canvas-accounts.csv` aside: `start` offers demo data only when that file is missing.
4. `setup`, choosing `~/canvas-fresh` as the folder, not `~/canvas-lms`. Docker Compose names the project, its containers and its volumes after the folder, so a second `canvas-lms` folder would share the current Canvas's database.
5. `start`: add the demo data, answer yes to ngrok, restart Cue's server, log in from the app.
6. Switch back: `stop` (in the rehearsal terminal), put the accounts file back, then the usual `start` in a new terminal. It writes the current Canvas's key back into `server/.env` (both use the same ngrok address).

Cleanup when done: `docker compose down -v` in `~/canvas-fresh` (its containers and data only), then delete `~/canvas-fresh` and `~/.config/cue/local-canvas-fresh.conf`.

What it can't rehearse, because this Mac has done it once already: installing Homebrew, git, Docker Desktop and ngrok; Docker's first start; Canvas's `*.docker` proxy and its password prompts (Canvas's setup skips them when the `http-proxy` container exists); and the external-drive offer (Docker's disk has room).

## Fix to `setup`

Right after the folder is typed, `setup` checks that it can use it, and asks again if not, before any download or "Start now?". The folder can be used when it exists and is writable, or when its nearest existing parent is writable so it can be created. Under `/Volumes`, that means the drive or image must already be attached. The message says why, for example that only attached drives live in `/Volumes`.

Written test first, in `scripts/local-canvas.test.sh`, like the script's other tests.

## Left to the builder

The exact wording of the message, and where the check lives (a small function next to `ask_folder`).
