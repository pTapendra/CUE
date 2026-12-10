# More Demo Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The demo semester has 5 courses and 7 students, everyone in every course, with weekday class meetings, 2–3 quizzes, a midterm, a final, and PDF and PowerPoint material in every course.

**Architecture:** Two format additions to `seed/local-canvas-seed.yml` (a `quizzes:` list; class meetings dated by `week` and `weekday`), read the same way by the Canvas loader (Ruby) and the mock Canvas (JavaScript); then the data itself, checked by the data test.

**Tech Stack:** YAML; Ruby (Canvas's `rails runner`; the data test uses macOS's system Ruby); Node 22 (`scripts/demo-files.mjs`, `scripts/mock-canvas.mjs`); bash 3.2 test runner `scripts/local-canvas.test.sh`.

**Spec:** `docs/superpowers/specs/2026-12-09-more-demo-data-design.md`

## Global Constraints

- Days are counted from the day the seed runs, inside the term (-42 to 70). Times (`"16:00"`) and answers (`"0.2"`) stay quoted.
- Only exams use the words Cue reads as an exam: `exam`, `midterm`, `mid-term`, `final`, `test` (whole words, any case). Class meetings and quizzes never do (a quiz titled with one would show in Cue as an exam).
- A class meeting is an event whose title starts with `Lecture` or `Lab`; it has a room in its title, `week` and `weekday` instead of `day`, and `from`/`to`.
- Re-running the seed on an existing Canvas adds and updates, never duplicates (titles stay unique within a course).
- The data test runs on macOS's system Ruby: no Ruby 3-only syntax in it. No file may contain the word the test bans (`spr[i]nt`).
- Work on a branch: `git switch -c more-demo-data` from `main`. The user's own uncommitted changes (`.gitignore`, `README.md`, `seed/local-canvas-accounts.csv`) never go into these commits: commit with explicit paths (`git commit -- <paths>`), and leave README edits uncommitted (README already holds the user's uncommitted edits); say so at the end.

## Review Focus

- The seed runs on a weekend: the classes still land Monday to Friday, in the week of the seed and the weeks around it (pinned by `eventDay` on a Sunday).
- The loader (Ruby) and the mock (JavaScript) put the same class on the same date: both count from the Monday of the seed's week, Monday as weekday 0.
- Re-seeding the user's existing Canvas: the old single quiz keeps its title ("Quiz 1: …") so it's found again, not duplicated.
- A class meeting of one course overlapping another course's: every student takes every course, so the data test refuses it.
- A quiz or class title containing an exam word (e.g. "Unit Test"): the data test refuses it.

---

### Task 1: Several quizzes per course, and class meetings dated by weekday

**Files:**
- Modify: `scripts/demo-files.mjs` (export `eventDay`)
- Modify: `scripts/mock-canvas.mjs:56-84` (`buildData`: quizzes list, `eventDay` for events)
- Modify: `scripts/local-canvas-seed.rb:61` (quiz loop), `:217-231` (`seed_event`), new `event_day`
- Modify: `seed/local-canvas-seed.yml` (each course's `quiz:` becomes a one-item `quizzes:` list; header comment explains `quizzes`, `week`, `weekday`)
- Test: `scripts/local-canvas.test.sh` (new `test_event_day_counts_from_the_monday_of_the_seed_week`; `test_seed_data_is_plain_yaml_with_the_demo_semester` reads `quizzes`)

**Interfaces:**
- Produces: `eventDay(event, today)` exported from `scripts/demo-files.mjs`: `event` is a seed event (`{ day }` or `{ week, weekday }`), `today` a `Date`; returns the whole number of days from `today`. With `week`/`weekday`: days to the Monday of `today`'s week (Monday to Sunday), plus `week * 7`, plus the weekday's index in `Mon Tue Wed Thu Fri Sat Sun`. Otherwise `event.day`.
- Produces: Ruby `event_day(data)` in `local-canvas-seed.rb`, the same rule from `TODAY` (`-(TODAY.cwday - 1) + week * 7 + index`), used for every date in `seed_event`.
- Produces: YAML `quizzes:` (list of the old `quiz:` entries) and event fields `week` (Integer), `weekday` (`Mon`…`Fri`).

- [ ] **Step 1: Create the branch**

Run: `git switch -c more-demo-data`
Expected: `Switched to a new branch 'more-demo-data'`

- [ ] **Step 2: Write the failing test**

Add to `scripts/local-canvas.test.sh` (2026-12-09 is a Wednesday; 2026-12-13 a Sunday):

```bash
test_event_day_counts_from_the_monday_of_the_seed_week() {
  local got
  got="$(node --input-type=module -e '
    import { eventDay } from "'"$HERE"'/demo-files.mjs";
    const wed = new Date(2026, 11, 9), sun = new Date(2026, 11, 13);
    console.log([
      eventDay({ week: 0, weekday: "Mon" }, wed),
      eventDay({ week: 1, weekday: "Fri" }, wed),
      eventDay({ week: -1, weekday: "Tue" }, wed),
      eventDay({ week: 0, weekday: "Mon" }, sun),
      eventDay({ day: 3 }, wed),
    ].join(" "));')"
  assert_eq "days" "-2 9 -8 -6 3" "$got"
}
```

In `test_seed_data_is_plain_yaml_with_the_demo_semester`, replace the `q = c["quiz"]` block with a loop over `c["quizzes"]` (an Array, at least 1 entry), keeping the same checks per quiz.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E "^FAILED|passed"`
Expected: FAILED `test_event_day_counts_from_the_monday_of_the_seed_week` (no export `eventDay`) and `test_seed_data_is_plain_yaml_with_the_demo_semester` (no `quizzes`); `test_seed_accounts_file_is_kept_out_of_git` also fails in this checkout because of the user's staged `.gitignore` (not this plan's; it passes on a clean copy).

- [ ] **Step 4: Implement**

- `eventDay(event, today)` in `scripts/demo-files.mjs`, as in Interfaces.
- `scripts/mock-canvas.mjs`: one assignment per quiz in `c.quizzes` (ids `id * 1000 + 900 + index`, same fields as today's single quiz); events dated with `eventDay(e, start)`.
- `scripts/local-canvas-seed.rb`: `c[:quizzes].each { |q| seed_quiz(course, q, …) }`; `event_day(data)`; `seed_event` uses it in place of `data[:day]` (all-day and timed).
- `seed/local-canvas-seed.yml`: `quiz:` → `quizzes:` with the same one quiz per course, titles unchanged; header comment documents `quizzes` and class meetings (`week`, `weekday`).

- [ ] **Step 5: Run the tests to verify they pass, and check the Ruby parses**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E "^FAILED|passed"; ruby -c scripts/local-canvas-seed.rb`
Expected: only `test_seed_accounts_file_is_kept_out_of_git` FAILED (the user's staged change); `Syntax OK`.

- [ ] **Step 6: Commit**

```bash
git add scripts/demo-files.mjs scripts/mock-canvas.mjs scripts/local-canvas-seed.rb seed/local-canvas-seed.yml scripts/local-canvas.test.sh docs/superpowers/specs/2026-12-09-more-demo-data-design.md docs/superpowers/plans/2026-12-09-more-demo-data.md
git commit -F - -- scripts/demo-files.mjs scripts/mock-canvas.mjs scripts/local-canvas-seed.rb seed/local-canvas-seed.yml scripts/local-canvas.test.sh docs/superpowers/specs/2026-12-09-more-demo-data-design.md docs/superpowers/plans/2026-12-09-more-demo-data.md <<'EOF'
Demo data: several quizzes per course, and classes dated by weekday

A course's quizzes are a list now, and a class meeting can be dated by week
and weekday (counted from the Monday of the week the seed runs), so classes
fall on weekdays whatever day it runs. The Canvas loader and the mock read
both the same way.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

### Task 2: The fuller semester

**Files:**
- Modify: `seed/local-canvas-seed.yml` (the data)
- Modify: `README.md` (Mock Canvas section: the files per course; leave uncommitted)
- Test: `scripts/local-canvas.test.sh` (`test_seed_data_is_plain_yaml_with_the_demo_semester`)

**Interfaces:**
- Consumes: Task 1's `quizzes:` list and `week`/`weekday` class meetings.

- [ ] **Step 1: Write the failing data checks**

In `test_seed_data_is_plain_yaml_with_the_demo_semester`, change and add checks (error text in quotes):
- `"5 courses"` (was 3); `"7 students"` (was 6); every student's courses equal all 5 codes: `"<name> courses"`; 5 different teachers: `"teachers"`.
- Per course: `quizzes` has 2 or 3 entries: `"<code> quizzes"`; no quiz title has an exam word: `"<title> exam word"`.
- Per course: an assignment or event title with `midterm` and one with `final` (whole word, any case): `"<code> midterm"`, `"<code> final"`.
- Per course: 5 to 10 class meetings (title starts `Lecture` or `Lab`): `"<code> class meetings"`; each has `week` in -1..2, `weekday` in `Mon`–`Fri`, no `day`, `from` before `to`: `"<title> class time"`; no exam word: `"<title> exam word"`.
- No two class meetings in the whole file overlap (same `week` and `weekday`, time ranges intersect): `"<title> overlaps <title>"`.
- Per course: at least one file with `pages` and one with `slides`: `"<code> pdf"`, `"<code> pptx"`; names end `.pdf` / `.pptx` to match.
- Keep every existing check (an exam with no date, time and answer quoting, due days in the term).

Exam word: `/\b(exam|midterm|mid-term|final|test)\b/i`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E -A2 "^FAILED: test_seed_data"`
Expected: FAILED with `5 courses; … 7 students; …` among the errors.

- [ ] **Step 3: Write the data in `seed/local-canvas-seed.yml`**

- New student (7th), in all courses; every existing student's `courses` lists all 5 codes.
- 2 new courses (codes, names, teachers your choice; university-level, in the same style), each with: 4–6 assignments through the term, a `Midterm Exam` and a `Final Exam` with due days, 2–3 quizzes of 3 questions each, 5–10 class meetings, 2–3 files (at least one PDF and one PowerPoint; at least one in a module).
- Existing courses: keep every assignment, quiz, event and file as they are (titles unchanged); add 1–2 quizzes each, 5–10 class meetings each, a `Final Exam` assignment to Software Engineering and Applied Statistics (Database Systems has its final as an event), a PowerPoint file to Database Systems (in its module, its Files tab stays hidden), and a PDF and a PowerPoint file to Applied Statistics.
- Class meetings across all 5 courses: weeks -1 to 1, Monday to Friday, 08:00–18:00, no overlaps; titles like `Lecture 5: Normal distributions (Room 204)` and `Lab 3: Joins (Lab B)`.
- Written content (slides, pages, questions) is real teaching text for the topic, like the existing files'.

- [ ] **Step 4: Run all script tests to verify they pass**

Run: `bash scripts/local-canvas.test.sh 2>&1 | grep -E "^FAILED|passed"`
Expected: only `test_seed_accounts_file_is_kept_out_of_git` FAILED (the user's staged change).

- [ ] **Step 5: Check the mock serves it**

Run, from the repo root:
```bash
MOCK_CANVAS_PORT=4190 node scripts/mock-canvas.mjs >/dev/null 2>&1 & M=$!
curl -s --retry 10 --retry-connrefused --retry-delay 1 -H "Authorization: Bearer maya" http://127.0.0.1:4190/api/v1/courses | grep -o '"course_code":"[^"]*"' | wc -l
curl -s -H "Authorization: Bearer maya" "http://127.0.0.1:4190/api/v1/calendar_events?all_events=true&context_codes[]=course_104" | grep -o '"title":"L[a-z]*[^"]*"' | head -3
kill $M
```
Expected: `5`, then class titles (`Lecture …`/`Lab …`) for course 104.

- [ ] **Step 6: Update the README's Mock Canvas notes**

The sentence listing slide files per course ("…Applied Statistics has none.") says which courses have which files now, keeping Software Engineering's and Database Systems' Import cases. Don't commit README (Global Constraints).

- [ ] **Step 7: Commit**

```bash
git commit -F - -- seed/local-canvas-seed.yml scripts/local-canvas.test.sh <<'EOF'
Demo data: a fuller semester, everyone in every course

Five courses (two new) and seven students (one new), each student in every
course. Every course has weekday lectures and labs around the day the seed
runs, two or three quizzes, a midterm and a final, and PDF and PowerPoint
material.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```
