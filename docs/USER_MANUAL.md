# Cue user's manual

This manual describes every part of Cue: each screen, setting and message, and what to do when something goes wrong. If you are new to Cue, start with the [user guide](USER_GUIDE.md). To install and run Cue, see the [README](../README.md).

## Contents

1. [What Cue does](#what-cue-does)
2. [Getting into Cue](#getting-into-cue)
3. [Syncing with Canvas](#syncing-with-canvas)
4. [Today](#today)
5. [Schedule](#schedule)
6. [Items: assignments, exams and events](#items-assignments-exams-and-events)
7. [Study plans](#study-plans)
8. [Courses and topics](#courses-and-topics)
9. [Study material](#study-material)
10. [Quizzes](#quizzes)
11. [Weak topics](#weak-topics)
12. [Reminders and the inbox](#reminders-and-the-inbox)
13. [Settings](#settings)
14. [Your privacy and your data](#your-privacy-and-your-data)
15. [Messages and what to do](#messages-and-what-to-do)
16. [Known limits](#known-limits)

## What Cue does

Cue is a phone app for university students who use Canvas. It does three things:

- **Plans the work.** It brings your courses, assignments and exams in from Canvas, and you can add your own.
- **Helps you start on time.** It suggests study blocks before each deadline, inside the hours you choose, and can remind you when a block starts.
- **Tests what you know.** It quizzes you on your own notes and slides, and shows which topics are weakest.

Cue only reads Canvas. It never changes anything there.

## Getting into Cue

The first screen says **Know what to study, and when.** It offers three ways in.

### Log in with Canvas

**Log in with Canvas** opens your school's Canvas login inside Cue. Log in as you normally do, and allow Cue to use your account if Canvas asks. Your Canvas login becomes your Cue account, so logging in again on another phone brings back the same schedule. Tap **Cancel** to stop.

This button appears only when the Cue server has Canvas login set up (see the [README](../README.md#run-the-server)).

### Connecting with a token

When the server has no Canvas login, the button says **Connect Canvas** and opens the **Connect Canvas** screen.

1. Under **Canvas address**, type your school's Canvas address, for example `yourschool.instructure.com`.
2. Tap **Open Canvas to create a token**. On the Canvas page, log in, tap **+ New Access Token**, copy the token, then tap **Done**.
3. Paste it under **Access token** and tap **Connect and sync**.

Cue keeps the token encrypted on its server, not on your phone. With the mock Canvas from the README, the token is the student's first name followed by `-mock-token`, for example `maya-mock-token`.

### Skip for now

**Skip for now · add dates by hand** opens Cue without Canvas. You add items yourself with the **+** button, and you can connect Canvas later from [Settings](#settings).

## Syncing with Canvas

A sync reads your courses, assignments, exams and calendar events from Canvas. To sync:

- tap the **sync** button at the top of Today or Schedule,
- pull down on Today, or
- in Settings, tap **Sync now**.

While Cue reads, it shows **Syncing…**. Under the title, Today and Schedule show when you last synced, for example **Canvas synced …**.

If nothing changed, the sync button briefly shows that you are in sync. Otherwise, **Check what Cue found** opens. Nothing is saved until you tap **Save**.

| Section | What it lists | What Save does |
|---|---|---|
| **New** | Items in Canvas that aren't in Cue yet, grouped by course and ticked | Adds the ticked items. Unticked items are skipped |
| **Changed** | Items whose title, due date or end changed in Canvas, showing the old and new value | Updates them |
| **Removed from Canvas** | Items that are gone from Canvas. They say **Will be removed from Cue** | Removes them |
| **Skipped** | Items you skipped before. Tap **Show … skipped** to see them | Adds any you tick again |

An exam with no date in Canvas says **Canvas has no date for this exam**. Pick a date, or leave it and add it later. Tap **Remove date** to clear one you picked.

After saving, a short message says what changed, for example **12 added**. If everything is already in Cue, the screen says **Cue is up to date with Canvas** and offers **Done**.

Settings → **Sync now** always opens the review, so you can bring back items you skipped.

## Today

Today is the first tab. From top to bottom it shows:

- The **sync**, **bell** (reminders inbox) and **profile** (Settings) buttons, and when you last synced.
- A strip with the days of this week. Days with something due are marked. Tap a day to open it in Schedule.
- **Up next**, which shows one of these:
  - **Plan your studying**, when you haven't set study times. Tap **Set study times**.
  - **… suggested study blocks**, when Cue has suggestions waiting. Tap **Review** to see them in Schedule.
  - **Study for …**, your next accepted study block, with **Start**, **Done**, **Move**, and **Stop** once started. An item you started is tagged **In progress**.
- Warnings when a study plan doesn't fit (see [Study plans](#study-plans)).
- **Due soon**: assignments and exams due in the next 7 days. Tap the circle to mark one done. Tap **See all** to open Schedule.
- **No date**: items without a date. Tap **Add date** to give one a date.

When there is nothing to show, Today says **Nothing due this week**.

When you mark an item done, a message says **Marked done** with **Undo**.

The **+** button adds an item (see [Items](#items-assignments-exams-and-events)).

## Schedule

Schedule shows your items and study blocks on a time grid.

- Choose **Day**, **3 days** or **Week** at the top. Use the arrows to move back and forward.
- Each course has its own color.
- Tap a study block to open it (see [Study plans](#study-plans)). Tap an item to edit it.
- When suggestions are on screen, a bar says how many, with **Accept all**.
- Pull down to reload. The **+** button adds an item.

## Items: assignments, exams and events

An item is an **Assignment**, an **Exam** or an **Event**. Items come from Canvas, or you add them yourself with **+**.

The **Add item** and **Edit item** sheet has these fields.

| Field | What it means |
|---|---|
| **Title** | For example *Statistics midterm* |
| **Type** | Assignment, Exam or Event |
| **Due or exam date** | When it is due, or when the exam is. Optional. **Remove date** clears it |
| **Ends** | Events only: when it ends. It must be after the start |
| **Study time** | Assignments and exams: how many hours of study Cue should plan. To start with, 2 hours for an assignment and 6 for an exam |
| **Course** | Which course it belongs to, or **None** |
| **Status** | **Not started**, **In progress**, **Done** or **Postponed** (when editing) |

An item from Canvas says **From Canvas. Your changes stay in Cue; the next sync may update the title and date.**

**Delete** asks **Delete this item?** and removes it from your schedule.

## Study plans

### Study times

Cue only suggests study blocks inside your study times, and never on top of your Canvas events. Open them from Today (**Set study times**) or from Settings → **Study times**.

- **Each day** has a start and end time, or is turned off (**No studying**). A time range must be 1 to 12 hours long, and may run past midnight. To start with, weekdays are 18:00 to 22:00 and weekends 10:00 to 16:00.
- **Daily limit** is the most study time Cue may plan in one day, from 1 to 12 hours. It starts at 3 hours.
- **Time zone** shows the time zone Cue plans in, which is your phone's.

Tap **Save** to keep your changes. Cue plans again straight away.

### How Cue plans

For every assignment and exam with a date and study time, Cue suggests one-hour study blocks:

- inside your study times, up to your daily limit,
- before the deadline, starting at most 5 days before an assignment and 10 days before an exam,
- never on top of an event or another study block.

Events get no study blocks. Cue plans again whenever your items, study times or blocks change.

When the study time doesn't fit, a warning on Today and Schedule says, for example, **Midterm Exam: 4 of 6 hours fit before Fri 13 Nov. Add study times, raise the daily limit or lower the hours.**

### Study blocks

Tap a block to open it. It shows:

- **Study: …**, tagged **Suggested** or **Accepted**,
- which deadline it is for, for example **Block 2 of 6 before the exam on …**,
- **Clashes with …**, if something in your schedule overlaps it,
- **Topics to review**, weakest first, for exams where you have taken quizzes (see [Weak topics](#weak-topics)).

From the block you can:

- **Accept** a suggested block.
- **Move** it. Pick a **New start** and tap **Move here**. The new time must be in the future, before the deadline, and free.
- Tap **Not this time** to drop it.
- Change **Study time**, the total hours this item needs. Cue plans again.

## Courses and topics

**Courses** lists your courses. Each shows its next deadline (**Next: …**), the progress of each exam's study plan, and **… needs a date** for exams without a date. When there are none, it says **No courses yet**.

Tap a course to open it. It has three tabs.

- **Exams**: one card per exam, with:
  - its date, or **Add date**,
  - a bar showing how many of its study blocks you accepted, or **No study blocks yet**,
  - **View in Schedule**,
  - **Weak topics**, weakest first,
  - **Quiz me** and **Add material for this exam**, once the exam has material.

  Past and finished exams are dimmed. With no exams, the tab says **No exams in this course.**
- **Work**: the course's assignments and events. Tap the circle to mark one done.
- **Topics**: the course's topics, each with how many items of material it has and its last quiz result, for example **3 items · Last quiz: 4 of 5 right** or **Not quizzed yet**. It also has **Add material** and **Quiz me on this course**.

Tap a topic to open it. You can **Rename** it, **Delete topic**, open its material, **Add material** or **Quiz me on this topic**. Deleting a topic removes its notes and the text of its slides from Cue.

## Study material

Material is what Cue quizzes you on. Each piece belongs to one topic and has a note, slides, or both. Open **Add material** from a course, a topic or an exam card.

| Field | What it means |
|---|---|
| **Topic** | An existing topic, or **New topic** with a name such as *Design patterns*. A course can't have two topics with the same name |
| **Note** | What you learned, in your own words. Up to 10,000 characters |
| **Slides** | A PDF or PowerPoint (.pptx) file, up to 25 MB and 500 pages |
| **For exam** | The exam this material is for, or **None**. Exam quizzes use only that exam's material |

For slides:

- **Choose file** picks a file from your phone. **Replace file** swaps it, and **Remove slides** removes it.
- **Import from Canvas** lists the course's PDF and PowerPoint files in Canvas, from its Files and its modules. Tick up to 5 and tap **Add**. Each file becomes its own material. Files already added say **Already added**. Locked files aren't listed.
- **What Cue read** shows the text Cue took from the file.

If Cue found little text, it says so. Scanned slides and text inside pictures can't be read, so add a note in your own words.

Cue keeps the text of your slides, not the file itself. To change material, tap it. **Delete** removes its note and the text of its slides.

## Quizzes

### Starting a quiz

Start a quiz with **Quiz me on this topic**, **Quiz me on this course**, or **Quiz me** on an exam card. Then:

1. Tick the material to use. A topic quiz ticks that topic's material, a course quiz ticks all of it, and an exam quiz offers only that exam's material.
2. Set **Questions**, from 3 to 10.
3. Tap **Start quiz**. Cue shows **Making your quiz…**.

### Answering

- Each question shows **Question … of …**. Pick an answer.
- Cue says **Right** or **Not quite**, explains why, and shows the passage it came from under **From your material · topic name**.
- Tap **Next**, and on the last question **See results**.
- If a question is wrong or unclear, tap **Flag this question** and choose **Wrong answer**, **Not in my material**, **Unclear** or **Other**, or **Flag without a reason**. A flagged question doesn't count.

Two notes may appear at the top:

- **Practice questions made without the question service.** The server has no question service key, so Cue made simpler questions itself.
- **Cue used part of your material because it was long.** The material was longer than one quiz can use.

### Results

The results show your score, for example **4 of 5 right**, and each topic's score, weakest first. Tap **Done** to close.

Every question quotes your own material. Cue drops any question it can't trace back to the material you selected. You can start up to 20 quizzes a day, unless the server sets another limit.

## Weak topics

Cue remembers each topic's last quiz result. Topics are ordered weakest first: the lowest share of right answers comes first, and topics you have never been quizzed on come last.

Weak topics appear in three places:

- **Weak topics** on each exam card, for topics with material for that exam (**Show all …** lists the rest),
- each topic's **Last quiz** line on the course's **Topics** tab,
- **Topics to review** on that exam's study blocks.

## Reminders and the inbox

### Reminders

For each accepted study block, Cue plans two reminders:

- **When the block starts**: **Time to start: …** for the first block, or **Study block: …** for the others.
- **When the block ends**: **How did it go?** Tap it to set the item to **Not started**, **In progress**, **Done** or **Postponed**, or tap **Later**.

The first time you accept a block, Cue explains reminders and asks you to **Allow** or choose **Not now**. Your phone then asks for its own permission.

Cue never sends more than 4 reminders a day, and none during your quiet hours. A reminder due in quiet hours moves to when they end. A start reminder that would then come after its block has ended is not sent. If you move or drop a block, its reminders change or go away.

### The inbox

The **bell** on Today opens **Reminders**, the reminders whose time has come. The number next to the bell is how many are waiting. Each shows its title and time, and **Dismiss**.

Reminders that were not sent as notifications are in the inbox too, with the reason: **Held back: quiet hours**, **Held back: 4 a day** or **Reminders are off**. A start reminder stays until its block ends. A follow-up stays until you answer it, the item is done, or 7 days pass.

Tapping a start reminder opens the block in Schedule. Tapping a follow-up asks **How did it go?** If the block is gone, Cue says **This study block is no longer in your plan.**

## Settings

Open Settings with the profile button. Tap **Done** to close.

| Section | Setting | What it does |
|---|---|---|
| **Canvas** | **Canvas** | Shows **Connected** and when you last synced (**read-only**), or **Not connected** with a button to connect |
| | **Sync now** | Reads Canvas and opens the review, including skipped items |
| | **Disconnect Canvas** | Stops reading Canvas. Your schedule and study plans stay, but nothing new comes in |
| **Study plan** | **Study times**, **Daily limit** | Open the study times screen (see [Study plans](#study-plans)) |
| **Reminders** | **Reminders** switch | Turns phone notifications for reminders on or off. Reminders still appear in the inbox |
| | **Quiet hours** | No notifications between these times. To start with, 22:00 to 08:00. Start and end must differ |
| | | If your phone blocks Cue's notifications, Settings says **Phone notifications are off for Cue.** with **Open phone settings** |
| **Privacy** | **What Cue keeps** | Lists what Cue stores (see [Your privacy and your data](#your-privacy-and-your-data)) |
| | **Delete all my data** | Removes your account and everything Cue holds for you, on every phone. This can't be undone |
| **Account** | **Log out** | Shown once Cue is tied to your Canvas account, by login or token. Your data stays saved. Connect Canvas again to get it back, on this phone or another |
| **About** | **Version** | The app version |

## Your privacy and your data

Settings → **What Cue keeps** says the same as this list.

- **No name or email.** Cue never asks who you are. It keeps a scrambled code for your Canvas account so it can find your schedule again, and can't turn that code back into your name.
- **Canvas access stays on the server.** It is encrypted on Cue's server and never kept on your phone.
- **Cue only reads Canvas.** It never changes anything in Canvas.
- **Your notes and slide text.** Cue keeps your notes and the text of your slides, not the files.
- **Quizzes.** Only the text of the material you selected is sent to the question service.
- **Files from Canvas.** Cue downloads them, keeps their text and deletes the file.
- **Reminders.** Cue keeps your quiet hours and which reminders you answered or dismissed.
- **You can remove it all** with **Delete all my data**.

## Messages and what to do

| Message | What it means | What to do |
|---|---|---|
| Cannot reach the Cue server. Check your connection and try again. | The phone can't reach the server | Check the server is running and the phone is on the same Wi-Fi. See the README's tip on the firewall or `--tunnel` |
| Canvas is not responding right now. Your saved schedule is still here. | Canvas didn't answer | Try again later. Everything already in Cue stays |
| Canvas no longer accepts Cue's access. Connect again. | Your Canvas access expired or was removed | Log in with Canvas or connect again |
| Connect your Canvas account first. | You aren't connected to Canvas | Connect from Today or Settings |
| The login took too long. Please try again. | The Canvas login timed out | Log in again |
| Canvas didn't complete the login. Please try again. | Canvas stopped the login, for example because you didn't allow Cue | Log in again and allow Cue |
| That sync is out of date. Please sync again. | The review stayed open too long | Sync again |
| Pick a time in the future. / Pick a time before the deadline. / Clashes with … / You already have a study block then. | A study block can't move to that time | Pick another time |
| Quiet hours must start and end at different times. | Quiet hours start and end are the same | Change one of them |
| This course already has a topic with that name. | Topic names must be unique in a course | Pick another name |
| This file is too large. Cue reads slide files up to 25 MB. | The file is too big | Split it, or add a note instead |
| Cue found little text in these slides. … | The slides are scanned or mostly pictures | Add a note in your own words |
| This file is locked in Canvas, so Cue can't read it. | Canvas doesn't let you download it yet | Try again once your teacher unlocks it |
| No PDF or PowerPoint files found for this course in Canvas. | The course has no slide files Cue can read | Choose a file from your phone instead |
| Cue couldn't make a quiz just now. Try again. | The question service didn't answer in time | Try again. It isn't counted toward your daily limit |
| Cue couldn't make questions from this material. Try again, or choose more material. | No question passed Cue's check against your material | Add more material, or choose more |
| You've made a lot of quizzes today. Try again tomorrow. | You reached the daily quiz limit | Try again after midnight |
| Some details are not valid. Please check and try again. | A field has a value Cue can't accept | Check the fields and try again |

## Known limits

- **Reminders in Expo Go.** Phone notifications may not appear reliably while Cue runs in Expo Go. The inbox always lists every reminder whose time has come.
- **One time zone.** Cue plans in your phone's time zone.
- **Slides only.** Cue reads PDF and PowerPoint (.pptx) files. It can't read older .ppt files, images, or text inside pictures.
- **Read-only Canvas.** Cue never submits work or changes anything in Canvas. Changes you make in Cue stay in Cue.
- **Study blocks are one hour.** You can change how many hours an item needs, but not the length of a block.
