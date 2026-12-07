# Study material, quizzes and weak topics: final report

**Branch:** `quiz-loop`, 29 commits ahead of `main`, all pushed. Nothing has been merged into `main`.
**Design:** `docs/superpowers/specs/2026-12-05-quiz-loop-design.md` (sections 1–15, and section 16 for Import from Canvas).
**Checks at the last commit:** 313 server tests, 382 app tests and 84 shell tests pass. Typecheck is clean, lint shows only 2 warnings that predate this work, and the Android bundle builds.

This feature completes Cue's promise: it plans the work, tells you when to start it, *and tests whether you know it*. It covers requirements R5 (study material), R6 (quizzes on request) and R7 (weak topics), and keeps N1 (an exam quiz uses only that exam's material), N3 (nothing about the student reaches the question service) and N4 (Cue only reads Canvas).

## What has been done

### 1. Study material (R5)
- Students keep material under **topics** in each course. A piece of material is a note, the text of a slide file, or both, and it can be linked to one exam of the course.
- **Slide files:**
  - PDF and PowerPoint (`.pptx`), up to 25 MB.
  - A file is judged by its content, not its name.
  - PowerPoint text is read slide by slide in the presentation's order. Speaker notes and pictures are skipped.
  - Old `.ppt` files, damaged files, password-protected PDFs and zip bombs are refused, and nothing is saved.
- **Only the text is stored, never the file.** Slides with little readable text are saved with a warning asking for a note in the student's own words.
- **Screens:** a Topics tab on the course page, a topic screen, and a material sheet to add, edit, replace or remove slides, and see "What Cue read".

### 2. Import from Canvas
- For a course from Canvas, **Import from Canvas** lists the course's PDF and PowerPoint files, newest first, with each file's size and where it is in Canvas ("Files" or a module's name).
- **Finding files:**
  - Cue reads both the Files list and the modules, so files still appear when a course hides its Files tab.
  - Locked files, files over 25 MB and other file types are left out.
- **Adding files:**
  - One file saves like an upload, with the note.
  - Several (up to 5) are each added as their own material.
  - A topic takes each Canvas file once, and the list marks files it already has.
  - When some files can't be added, Cue says which ones and why.
- **Security:**
  - The Canvas token is sent only to the Canvas host, and never again once a download redirect leaves it.
  - Downloads stop past 25 MB, and the bytes must really be a PDF or PowerPoint file.
  - The downloaded file is deleted once its text is read.
- **Developer key:** it needs four more read-only scopes, seven in all, listed in the README.

### 3. Quizzes on request (R6)
- A student asks for a quiz on a topic, a course or an exam, chooses the material and the number of questions (3 to 10), and answers one question at a time.
- **Question service:**
  - With an API key, questions come from Claude. Without one, simple practice questions are made offline, so Cue works with no account anywhere.
  - Every question must quote the student's material word for word, or it is dropped.
  - All `CUE_QUESTION_*` settings are in the README.
- **Limits:** 20 quizzes a day, counted from the student's local midnight. Making a quiz is stopped after 45 seconds, and long material is trimmed (the app says so).
- **Privacy:** only the selected material's text is sent, under opaque labels (M1, M2, …). File names, course names, topic names, exam titles, Canvas IDs and anything else about the student never are, and tests check this.
- **Feedback:** after each answer, the right answer, an explanation and the quoted source.
- **Flagging:** a student can flag a question, with an optional reason (Wrong answer, Not in my material, Unclear, Other). A flagged question doesn't count.
- **The end:** the score, then the result per topic, weakest first.

### 4. Weak topics (R7)
- **Order:** topics are listed weakest first, by the share right in their last quiz. Ties go to the older quiz, then the name. Topics never quizzed come last.
- **Topics tab:** each topic shows "Last quiz: 2 of 5 right" or "Not quizzed yet".
- **Exam card** (for an exam with material): its 3 weakest topics, "Show all", **Quiz me**, and **Add material for this exam**, which opens the sheet with the exam chosen.
- **Study blocks:** each block for an exam shows **Topics to review**: the exam's quizzed topics, weakest first, with their results. The Planner asks the Progress Tracker for them. Assignment blocks, and exams without results, show nothing extra.

### 5. Accounts and privacy
- **Account switch:** when an unlinked phone logs in to an existing account, everything the student made now moves with it: topics, material, quizzes and results.
  - Before this, material was deleted with the old account.
  - Items on a Canvas course or exam are re-pointed to the other account's copy, or the course or exam moves too.
  - A topic with the same name in the same course is merged.
  - Nothing the student wrote is lost.
- **What Cue keeps** (Settings) now says:
  - Cue keeps your notes and the text of your slide files, not the files themselves.
  - A quiz sends only the text of the material you selected.
  - An imported Canvas file is downloaded, its text kept, and the file deleted.

### 6. Tools for testing
- **Mock Canvas** (`npm run mock-canvas`) now has:
  - slide files: a PDF in Files and a module, one only in a module, a locked one, and a PowerPoint file
  - a course that hides its Files tab
  - a file store on the next port that refuses any request carrying a token
- **Server lockfile:** it now lists the platform builds of two packages that npm had left out. Before this, a fresh `npm ci` left the tests unable to start.

### Fixed during the phone test
- **What Cue keeps** was missing the two lines from the design. They are added, and a test checks the screen shows them.
- **The floating gear** that covered text on What Cue keeps is **not part of Cue**. It is Expo Go's own developer-tools button, drawn over every app in Expo Go, and it doesn't exist in a release build. It can be dragged aside or turned off in Expo Go's developer menu.

  Cue's own floating controls are the "+" button and the toast. A test checks that every screen with the "+" button leaves room for it, and that nothing else on a screen floats over content.

## What remains

### Before merging
1. **Phone retest**, with the server and the mock Canvas restarted:
   - What Cue keeps
   - PowerPoint upload, import, and a pictures-only deck
   - Topics to review on an exam's study block
   - flag reasons
   - an account switch with material
   - the items still open from the first phone test: an exam-only quiz, airplane mode, weak-topic order, the exam card, and edit/delete
2. **A real Claude run** with `CUE_QUESTION_API_KEY` set, before the demo. The Claude path is so far tested only with a stand-in for the API.
3. **A real Canvas test of Import from Canvas.** Two things are assumed to work as the mock does:
   - how Canvas answers a student whose course hides its Files tab
   - how downloads work with a scoped token

   Students who connected before the new scopes must connect again.
4. **Merge** `quiz-loop` into `main`, when you approve.

### Known limits (by design)
- Speaker notes in PowerPoint files and old `.ppt` files are not read.
- Hidden PowerPoint slides are read like the others.
- `GET /api/exams/:id/topics` exists as specified, but the app doesn't need it: the exam card takes its topics from the course's list, which is already in order.
- **npm 11.6.0 drops platform packages** from the lockfile when a package is installed. After adding a server package, check that the lockfile diff only adds lines, and use `npm ci` rather than `npm install` to set up.

## P2 design document (*Cue Architecture and Design*): what needs updating

1. **Figure 1 and Table 1, Data layer:** "Database for all entities and a file store for slides" → "Database for all entities; Canvas token stored encrypted". Cue keeps slide text, not files, so there is no file store.
2. **Table 1, Material Store:** "Saves notes and slide files under topics" → "Saves notes and slide **text** under topics; extracts the text from PDF and PowerPoint slides, uploaded or imported from Canvas."
3. **Table 1, Canvas Reader:** add "lists and downloads a course's PDF and PowerPoint files when the student asks (Import from Canvas)".
4. **Table 1, Planner:** "orders topics by quiz results" is now concrete. An exam's study blocks list its topics to review, weakest first, which the Planner gets from the Progress Tracker.
5. **Table 2, CanvasClient:** still GET only. Add that it reads course files and modules, follows download redirects without the token (the token never leaves the Canvas host), and that the developer key has seven read-only scopes.
6. **Table 2, QuestionGenerator:** add that an offline generator is used when no API key is set, and that the provider is Claude, with the model chosen in settings.
7. **§2.1 V (Privacy):** add that a file imported from Canvas is deleted once its text is read, and that the question service gets only opaque labels and the selected text: no names, titles or IDs.
8. **§2.2 I (Canvas access route):** OAuth is now in place ("Log in with Canvas"), with a pasted personal token as the fallback. The text still says OAuth is a possible future change.
9. **§2.2 II:** name where the prompt lives (`server/config/question-prompt.md`) and the `CUE_QUESTION_*` settings.
10. **§2.3 III:** the little-text warning also applies to PowerPoint files and imported files.
11. **§2.3 IV:** add that flagged questions don't count in results, and that a flag can carry an optional reason.
12. **§3.2 and Figure 3 (Quiz on request):**
    - Answers are sent one at a time (`POST …/answer` per question), not all at once, so feedback comes after each question.
    - Each result goes to the Progress Tracker as it is answered.
    - Add the daily limit and the 45-second limit.
13. **Accounts** (new, short): when a phone that was used without an account logs in to an existing Canvas account, its courses, items, topics, material, quizzes and results move to that account.
