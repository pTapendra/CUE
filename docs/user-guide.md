# Cue user guide

Cue is a phone app for university students who use Canvas. It brings your deadlines and exams into one place, plans study time before them, reminds you to start, and quizzes you on your own notes and slides so you can see which topics are weakest.

This guide is for students using the app. To install and run Cue, see the [README](../README.md). To change the code, see the [developer guide](developer-guide.md).

## What you can do, and where it is in this guide

| Use case | What it does | Section |
| --- | --- | --- |
| UC1 Retrieve schedule data | Bring your courses, deadlines and exams in from Canvas | [2](#2-bring-in-your-canvas-courses-uc1) |
| UC2 View and edit the schedule | See your week, add and edit work, set its status | [3](#3-your-schedule-uc2) |
| UC3 Suggest a study schedule | Get study blocks before each deadline and accept, move or reject them | [4](#4-study-plan-uc3) |
| UC4 Start reminder and follow-up | Get told when a study block starts, and asked afterwards how it went | [5](#5-reminders-uc4) |
| UC5 Add study material | Keep notes and slide text under topics in each course | [6](#6-study-material-uc5) |
| UC6 Quiz on request | Get a multiple-choice quiz from the material you choose | [7](#7-quizzes-uc6) |
| UC7 Show weak topics | See which topics you did worst on, for a course or an exam | [8](#8-weak-topics-uc7) |

The app has three tabs at the bottom: **Today**, **Schedule** and **Courses**. The profile icon at the top of every tab opens **Settings**.

## 1. First start

When you open Cue for the first time, the Welcome screen offers three ways in:

- **Log in with Canvas**: opens your school's Canvas login inside the app. This appears when your Cue server is set up for it.
- **Connect Canvas**: paste a Canvas access token instead (see [2.2](#22-connect-with-an-access-token)).
- **Skip for now · add dates by hand**: use Cue without Canvas. You can connect later in Settings.

Cue never asks for your name or email.

## 2. Bring in your Canvas courses (UC1)

### 2.1 Log in with Canvas
1. Tap **Log in with Canvas** and sign in as you normally do.
2. Cue reads your courses, assignments, exams and calendar events. It only reads: it never changes anything in Canvas.
3. The **review** screen lists what Cue found (see [2.3](#23-check-what-cue-found)).

### 2.2 Connect with an access token
1. Tap **Connect Canvas**. Enter your school's Canvas address, for example `yourschool.instructure.com`.
2. Tap **Open Canvas to create a token**. In Canvas: **Account → Settings → Approved Integrations → + New Access Token**. Copy the token; Canvas shows it only once.
3. Paste it into **Access token** and tap **Connect and sync**.

The token is stored encrypted on the Cue server, never on your phone. You can delete it in Canvas at any time.

### 2.3 Check what Cue found
Nothing is saved until you confirm it. The review screen shows:
- **New** items, ticked. Untick anything you don't want; Cue remembers what you skipped, and **Show N skipped** brings them back.
- **Changed** items (a new date or title in Canvas).
- **Removed from Canvas**: items Cue will remove.
- Exams with **Canvas has no date for this exam**: enter the date yourself, or leave it and add it later.

Tap **Save**. Cue recognises exams by their titles (exam, midterm, final, test). You can change an item's type later.

### 2.4 Sync again later
Tap the **sync icon** at the top of Today, Schedule or Courses, or **Settings → Sync now**. The line under the header says when Canvas was last synced. If nothing changed, you see a check mark and no review screen.

If Canvas rejects your login (for example, the token was deleted), Cue asks you to connect again and keeps everything already saved.

## 3. Your schedule (UC2)

### 3.1 Today
Today shows **Up next** (today's study blocks), what is **due soon**, and exams that still need a date (**Add date**). Tick the circle next to an item to mark it done.

### 3.2 Schedule
Schedule is a time grid of your deadlines, Canvas events and study blocks.
- Switch between **Day**, **3 days** and **Week**.
- Use the arrows for earlier or later days. Tap the Schedule tab again to come back to today.

### 3.3 Add, edit and delete work
- Tap **+** to add an item: a title, its type (**Assignment**, **Exam** or **Event**), the due or exam date, its course, and for assignments and exams the **study time** it needs.
- Tap an item to edit it. Canvas items can be edited too; your changes to the type and status stay when you sync.
- Set its status: **Not started**, **In progress**, **Done** or **Postponed**.
- **Delete** removes it from your schedule.

### 3.4 Courses
Courses lists your courses, each exam's study-plan progress, and exams that need a date. Tap a course to see its **Exams**, its **Work**, and its **Topics** (section [6](#6-study-material-uc5)).

## 4. Study plan (UC3)

### 4.1 Tell Cue when you can study
**Settings → Study times**: for each day of the week, the hours you can study, or **No studying**. Set a **Daily limit** for the most study time in one day. Tap **Save**.

### 4.2 Suggested study blocks
Cue suggests one-hour study blocks before each exam and assignment that isn't done, inside your study times and daily limit, nearest deadline first. Suggestions appear on Schedule and Today. When there isn't enough free time before a deadline, Cue says so.

Each item's **study time** (in its edit sheet) sets how many hours Cue plans for it.

### 4.3 Accept, move or reject
Tap a block to open it:
- **Accept** keeps it in your plan. Accepted blocks never move on their own.
- **Move** lets you pick a new start, then **Move here**.
- **Not this time** rejects it; Cue suggests another time if there is one.
- **Accept all** (on Schedule) accepts every suggestion on screen.

On Today, **Start** marks the work In progress, **Done** marks it done, and **Stop** sets it back to Not started.

## 5. Reminders (UC4)

### 5.1 Turning them on
The first time you accept a block, a card explains reminders. **Allow** shows your phone's own permission prompt. **Not now** is fine too: reminders still reach the in-app inbox.

### 5.2 What you get
- **When a block starts**: "Time to start: *item*" for an item's first block, "Study block: *item*" for later ones. Tap it to open the block.
- **When a block ends**: "How did it go?". Tap it and choose **Not started**, **In progress**, **Done** or **Postponed**. **Later** keeps it in the inbox.
- Only accepted blocks get reminders. Moving a block moves its reminders; rejecting it removes them.
- The text on your lock screen shows the item and times, never the course name or scores.

### 5.3 Limits and the inbox
- At most **4 reminders a day**, and none in your **quiet hours** (22:00–08:00 unless you change them). A reminder due in quiet hours waits until they end.
- Anything held back goes to the **inbox**, with the reason. The bell on Today shows how many are waiting. Tap one to open it, or **Dismiss** it.

### 5.4 Settings
**Settings → Reminders**: turn reminders on or off, and set quiet hours. If your phone blocks notifications for Cue, Settings says so, with **Open phone settings**.

On Android a reminder can arrive a few minutes late. If you force-stop the app, notifications come back when you next open it; the inbox always has them.

## 6. Study material (UC5)

Material lives under **topics** in each course: **Courses → a course → Topics**.

### 6.1 Add material
1. Tap **Add material**.
2. Pick a topic, or type a **New topic**.
3. Add a **note** in your own words, a **slide file**, or both:
   - **Choose file** takes a PDF or PowerPoint (`.pptx`) file of up to 25 MB from your phone.
   - **Import from Canvas** (for Canvas courses) lists the course's PDF and PowerPoint files, from Files and from modules. Pick up to 5; each becomes its own material.
4. Optionally link it to an exam under **For exam**.
5. Tap **Save**.

Cue keeps only the **text** of a slide file, never the file. If it finds little text (for example, scanned slides or text inside pictures), it saves the material anyway and suggests adding a note. Old `.ppt` files, damaged files and password-protected PDFs are refused.

From an exam on a course's Exams tab, **Add material for this exam** opens the same sheet with the exam already chosen.

### 6.2 See, edit and delete
- Tap a topic to see its material. Tap a piece of material to edit the note, the exam, or the topic, **Replace file** or **Remove slides**.
- **What Cue read** shows the text Cue took from a slide file.
- On a topic's screen, **Rename** or **Delete topic**. Deleting a topic removes its material, quizzes and results.

Cue never asks you to write notes or take quizzes. When you want to, they're here.

## 7. Quizzes (UC6)

### 7.1 Start a quiz
Start from:
- a topic: **Quiz me on this topic**
- a course's Topics tab: **Quiz me on this course**
- an exam: **Quiz me** on its card (only material linked to that exam can be used)

Choose the material to use and the number of **Questions** (3 to 10), then **Start quiz**. Making a quiz can take a few seconds.

### 7.2 Answer
- One question at a time, four options, one right.
- After each answer: **Right** or **Not quite**, the explanation, and the passage from your material the question came from.
- **Flag this question** if it is wrong, not in your material or unclear. A flagged question doesn't count in your results.
- At the end, **See results**: your score and the result per topic, weakest first.

If your Cue server has no question-service key, questions are simpler fill-in-the-blank practice questions made from your material, and the quiz says so. You can make up to 20 quizzes a day. If a quiz can't be made, Cue says so and **Try again** keeps your choices.

## 8. Weak topics (UC7)

- **Topics tab**: topics are listed weakest first, by your last quiz on each ("Last quiz: 2 of 5 right"). Topics you haven't been quizzed on show "Not quizzed yet", last.
- **Exam card** (Courses → a course → Exams), for an exam with material: its weakest topics, **Show all N**, **Quiz me** and **Add material for this exam**.
- **Study blocks**: a block for an exam with quiz results shows **Topics to review**, weakest first, so you know what to work on in that block.

## 9. Settings and privacy

- **What Cue keeps** explains what is stored: no name or email; your Canvas login encrypted on the server; your notes and the text of slide files, not the files; quiet hours and which reminders you answered. A quiz sends only the text of the material you selected.
- **Disconnect Canvas**: Cue stops reading Canvas. Your schedule and study plans stay.
- **Log out**: signs this phone out.
- **Delete all my data**: removes your account and everything Cue holds for you, on every phone.

## 10. If something goes wrong

| What you see | What to do |
| --- | --- |
| "Cannot reach the Cue server" | The server isn't running, or the phone can't reach it. See the README's connection section. |
| "Canvas no longer accepts Cue's access. Connect again." | Log in with Canvas again, or create a new token in Canvas. Your saved data stays. |
| "Canvas is not responding" | Try again later. Your saved schedule is still here. |
| "Cue couldn't make a quiz just now" | Tap **Try again**. If it keeps failing, choose more material. |
| "Cue found little text in these slides" | Add a note in your own words so quizzes have something to use. |
| "You've made a lot of quizzes today" | The daily limit is reached; try again tomorrow. |
| No reminder arrived | Check the inbox (bell on Today). Check Do Not Disturb, battery saver, and notification permission in your phone's settings. |
