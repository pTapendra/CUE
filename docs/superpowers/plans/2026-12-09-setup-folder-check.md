# Setup Folder Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `scripts/local-canvas.sh setup` checks that it can use the folder for Canvas as soon as it's typed, says why not, and asks again, before any download or "Start now?".

**Architecture:** A new function `folder_problem` decides whether a path can hold Canvas and prints the reason when it can't. `ask_folder` uses it to re-ask, giving up after three unusable answers; `cmd_setup` stops when it gives up.

**Tech Stack:** Bash 3.2 (macOS `/bin/bash`), the script's own test runner `scripts/local-canvas.test.sh`.

**Spec:** `docs/superpowers/specs/2026-12-09-fresh-setup-rehearsal-design.md` (section "Fix to `setup`")

## Global Constraints

- Runs under macOS `/bin/bash` 3.2: no `mapfile`, associative arrays or `${var,,}`.
- Never run as root (the script refuses); tests rely on `chmod 555` making a folder read-only.
- Tests run on a Mac only (CI doesn't run `local-canvas.test.sh`), but must not depend on the real `/Volumes`: pass a fake volumes folder, as `list_external_drives` does.
- Messages are plain sentences, like the script's others. Commit messages carry no sprint labels.
- Work on a branch, not `main`: `git switch -c setup-folder-check`. The uncommitted README changes on `main` stay out of these commits.

## Review Focus

- Unusable default and no more input (stdin at end, as in tests and pipes): `ask_folder` must give up, not loop forever.
- A path whose nearest existing part is a file (`$T/file/canvas-lms`): refused, "You can't create folders in $T/file."
- A folder on an attached drive (`/Volumes/CanvasDev/canvas-lms`, faked as `$T/V/Attached/canvas-lms`): still accepted.
- A path with a space (`$T/with space/canvas-lms`): accepted, and printed back whole.
- Re-running setup on an installed Canvas: the saved folder exists and is writable, so the default is accepted with no extra prompt.

---

### Task 1: Check the folder when it's typed

**Files:**
- Modify: `scripts/local-canvas.sh` (new `folder_problem` before `ask_folder`, line ~48; `ask_folder` lines 50-61; the `ask_folder` call in `cmd_setup`, line ~779)
- Test: `scripts/local-canvas.test.sh` (next to `test_ask_folder_wants_a_full_path`, line ~665)

**Interfaces:**
- Produces: `folder_problem <dir> [volumes_dir]`: `volumes_dir` defaults to `/Volumes`. Exit 0 and prints nothing when `<dir>` can hold Canvas; exit 1 and prints one line saying why when it can't.
- Produces: `ask_folder <question> <default>`: as today, plus: an unusable full path prints `folder_problem`'s reason to stderr and asks again; after 3 unusable answers in a row (not a full path, or a `folder_problem`), returns 1 and prints nothing to stdout.

- [ ] **Step 1: Create the branch**

Run: `git switch -c setup-folder-check`
Expected: `Switched to a new branch 'setup-folder-check'`

- [ ] **Step 2: Write the failing tests**

Add to `scripts/local-canvas.test.sh`:

```bash
test_folder_problem_accepts_folders_it_can_use() {
  mkdir -p "$T/existing" "$T/V/Attached" "$T/with space"
  assert_true "existing folder" folder_problem "$T/existing" "$T/V"
  assert_eq "says nothing" "" "$(folder_problem "$T/existing" "$T/V")"
  assert_true "new folder it can create" folder_problem "$T/existing/new/canvas-lms" "$T/V"
  assert_true "on an attached drive" folder_problem "$T/V/Attached/canvas-lms" "$T/V"
  assert_true "with a space" folder_problem "$T/with space/canvas-lms" "$T/V"
}

test_folder_problem_says_why_a_folder_cant_be_used() {
  mkdir -p "$T/V" "$T/ro"
  chmod 555 "$T/V" "$T/ro"
  touch "$T/file"
  assert_eq "not an attached drive" \
    "$T/V/Gone isn't an attached drive. Only attached drives and disk images appear in $T/V: choose a folder on one of them, or in your home folder." \
    "$(folder_problem "$T/V/Gone/canvas-lms" "$T/V")"
  assert_eq "read-only parent" "You can't create folders in $T/ro." "$(folder_problem "$T/ro/canvas-lms" "$T/V")"
  assert_eq "read-only folder" "You can't write to $T/ro." "$(folder_problem "$T/ro" "$T/V")"
  assert_eq "a file" "$T/file is a file, not a folder." "$(folder_problem "$T/file" "$T/V")"
  assert_eq "under a file" "You can't create folders in $T/file." "$(folder_problem "$T/file/canvas-lms" "$T/V")"
  assert_false "status" folder_problem "$T/ro/canvas-lms" "$T/V"
}

test_ask_folder_asks_again_with_the_reason() {
  local got
  mkdir "$T/ro"
  chmod 555 "$T/ro"
  got="$(printf '%s\n%s\n' "$T/ro/canvas-lms" "$T/ok/canvas-lms" | ask_folder "Where?" "$HOME/canvas-lms" 2>"$T/err")"
  assert_eq "second answer" "$T/ok/canvas-lms" "$got"
  assert_contains "says why" "You can't create folders in $T/ro." "$(cat "$T/err")"
}

test_ask_folder_gives_up_after_three_unusable_answers() {
  mkdir "$T/ro"
  chmod 555 "$T/ro"
  printf '%s\n' "$T/ro/a" "relative" "$T/ro/c" "$T/ok" | ask_folder "Where?" "$HOME/canvas-lms" >"$T/out" 2>/dev/null
  assert_eq "status" "1" "$?"
  assert_eq "nothing chosen" "" "$(cat "$T/out")"
  # An unusable default with no input left must not loop forever.
  ask_folder "Where?" "$T/ro/canvas-lms" </dev/null >/dev/null 2>&1
  assert_eq "default at end of input" "1" "$?"
}

test_setup_stops_at_an_unusable_folder_before_downloading() {
  export CUE_LOCAL_CANVAS_SETTINGS="$T/none.conf"
  DOCKER_APP="$T"
  stub brew 'exit 0'
  stub git 'echo "$*" >>"$T/git.log"; exit 0'
  stub ngrok 'exit 0'
  stub docker 'exit 0'
  stub open 'exit 0'
  mkdir "$T/ro"
  chmod 555 "$T/ro"
  (cmd_setup) < <(printf '%s\n' "$T/ro/a" "$T/ro/b" "$T/ro/c") >"$T/out" 2>&1
  assert_eq "status" "1" "$?"
  assert_contains "says why" "You can't create folders in $T/ro." "$(cat "$T/out")"
  case "$(cat "$T/out")" in *"Start now?"*) assert_eq "stopped before Start now?" "stopped" "asked" ;; esac
  case "$(cat "$T/git.log" 2>/dev/null)" in *fetch* | *init*) assert_eq "nothing downloaded" "none" "git ran" ;; esac
}
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E "FAILED|passed"`
Expected: the five new tests FAILED (`folder_problem: command not found`, and `ask_folder` returning the unusable answer); the other 87 pass.

- [ ] **Step 4: Implement `folder_problem <dir> [volumes_dir]` in `scripts/local-canvas.sh`, just above `ask_folder`**

Walk up from `<dir>` to the nearest existing path, the way `free_gb` does. In this order:
- `<dir>` exists and isn't a folder: `<dir> is a file, not a folder.`
- `<dir>` exists, not writable: `You can't write to <dir>.`
- nearest existing path is `volumes_dir`: `<volumes_dir>/<first name after it> isn't an attached drive. Only attached drives and disk images appear in <volumes_dir>: choose a folder on one of them, or in your home folder.`
- nearest existing path isn't a writable folder: `You can't create folders in <that path>.`
- otherwise exit 0, printing nothing.

- [ ] **Step 5: Make `ask_folder` use it, giving up after 3 unusable answers**

Keep its prompt and the existing "Please enter a full path, like … or ~/canvas-lms." message; that answer now counts toward the 3. A full path with a `folder_problem` prints the reason to stderr and asks again. After the third unusable answer, return 1.

- [ ] **Step 6: Stop `cmd_setup` when `ask_folder` gives up**

At the call `DIR="$(ask_folder "Where should Canvas go?" "$DIR")"`, add `|| die "Choose a folder you can write to, then run setup again."`

- [ ] **Step 7: Run all script tests to verify they pass**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E "FAILED|passed"`
Expected: `92 passed, 0 failed` (87 existing + 5 new), `test_ask_folder_wants_a_full_path` included.

- [ ] **Step 8: Commit**

```bash
git add scripts/local-canvas.sh scripts/local-canvas.test.sh \
  docs/superpowers/specs/2026-12-09-fresh-setup-rehearsal-design.md \
  docs/superpowers/plans/2026-12-09-setup-folder-check.md
git commit -F - <<'EOF'
Local Canvas: setup checks the folder for Canvas as soon as it's typed

It says why a folder can't be used (not an attached drive under /Volumes,
read-only, or a file) and asks again, and stops after three tries, before
any download or "Start now?". Before, a folder under /Volumes for a drive
that wasn't attached failed only after "Start now?", with mkdir's
"Permission denied".

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```
