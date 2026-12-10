# Cue user guide

This guide walks you through Cue for the first time, from logging in to finding your weakest topic before an exam. It takes about 15 minutes. For every screen, setting and message in detail, see the [user's manual](USER_MANUAL.md).

Cue is a study app for students who use Canvas. It brings your deadlines and exams in from Canvas, suggests study time before each one, and quizzes you on your own notes and slides.

## Before you start

You need:

- **Expo Go** on your phone, signed in to an Expo account.
- The Cue server and app running on a computer, as the [README](../README.md#quick-start) describes. The app shows a QR code. Scan it (iPhone: Camera app, Android: Expo Go) and Cue opens on your phone.

This guide uses the demo student from the README, **Maya**, on the local Canvas. To try it with your own school's Canvas, use your own login instead.

## 1. Log in

When Cue opens for the first time, you see **Know what to study, and when.**

1. Tap **Log in with Canvas**.
2. Canvas's own login page opens inside Cue. Log in as `maya.thompson@students.cue.demo` with the password `maya-cue2026`.
3. If Canvas asks whether Cue may use your account, allow it.

You don't create a Cue account. Your Canvas login is your Cue account, and Cue never asks for your name or email.

> If you see **Connect Canvas** instead of **Log in with Canvas**, the server has no Canvas login set up. You connect with a Canvas access token instead (see [Connecting with a token](USER_MANUAL.md#connecting-with-a-token)). With the mock Canvas, the token is `maya-mock-token`.

You can also tap **Skip for now · add dates by hand** and use Cue without Canvas. You can connect later from Settings.

## 2. Check what Cue found

After you log in, Cue reads Canvas and shows **Check what Cue found**. Nothing is saved until you confirm it.

1. Under **New**, every course, assignment and exam is grouped by course and ticked. Untick anything you don't want in Cue. Unticked items are skipped, and you can bring them back later.
2. Some exams have no date in Canvas. They say **Canvas has no date for this exam**. Pick the date if you know it, or leave it for later.
3. Tap **Save**. A short message says how many items were added.

## 3. Find your way around

Cue has three tabs at the bottom.

- **Today** shows what to do next (**Up next**), what is **Due soon** in the next 7 days, and items with **No date**.
- **Schedule** shows your deadlines and study blocks on a calendar. Switch between **Day**, **3 days** and **Week** at the top.
- **Courses** lists your courses, each with its next deadline and how far its exam study plan has got.

At the top of Today you'll find three buttons:

- The **sync** button reads Canvas again. You can also pull down on Today to sync.
- The **bell** opens your reminders.
- The **profile** button opens **Settings**.

## 4. Tell Cue when you can study

Cue only suggests study time inside the hours you choose.

1. On Today, the **Up next** card says **Plan your studying**. Tap **Set study times**. (You can also go to Settings, then **Study times**.)
2. For each day, set a start and end time, or turn the day off. To start with, weekdays are 18:00 to 22:00 and weekends are 10:00 to 16:00.
3. Set your **Daily limit**, the most study time Cue may plan in one day. It starts at 3 hours.
4. Tap **Save**.

## 5. Accept your study plan

Cue now suggests one-hour study blocks before each deadline. It never puts them on top of your Canvas events.

1. On Today, the **Up next** card says how many suggested study blocks there are. Tap **Review**. The Schedule opens on the first one.
2. Tap a block. The sheet says which deadline it is for, for example **Block 1 of 6 before the exam on …**.
3. Tap **Accept** to keep it. Tap **Move** to pick another time and then **Move here**, or tap **Not this time** to drop it.
4. To keep every suggestion on screen at once, tap **Accept all**.

If not all the study time fits before a deadline, a notice with a warning sign says how many hours fit and what to change.

Once a block is accepted, it appears on Today as **Up next**. Tap **Start** when you begin and **Done** when the work is finished.

## 6. Add your study material

Quizzes are made from your own material, so add some first.

1. Open **Courses**, tap a course, then the **Topics** tab.
2. Tap **Add material**.
3. Under **Topic**, pick a topic or tap **New topic** and name it, for example *Design patterns*.
4. Add a **Note** in your own words, slides, or both:
   - **Choose file** picks a PDF or PowerPoint file from your phone.
   - **Import from Canvas** lists your course's slide files in Canvas. Tick up to 5 and tap **Add**.
5. Under **For exam**, pick the exam this material is for. This lets Cue quiz you for that exam.
6. Tap **Save**.

To check what Cue could read from a file, open the material and tap **What Cue read**.

## 7. Take a quiz

1. On a topic, tap **Quiz me on this topic**. You can also tap **Quiz me** on an exam, or **Quiz me on this course**.
2. Tick the material to use, and set the number of **Questions** (3 to 10).
3. Tap **Start quiz** and wait while it shows **Making your quiz…**.
4. Pick an answer. Cue says **Right** or **Not quite**, explains why, and shows the passage from your material that the question came from.
5. Tap **Next**, and at the end **See results**.

If a question looks wrong, tap **Flag this question** and say why. A flagged question doesn't count toward your score.

## 8. See what to study next

Your results show your score and each topic's result, weakest first. Cue keeps them:

- On the course's **Exams** tab, each exam card lists its **Weak topics**, weakest first.
- On the **Topics** tab, each topic shows its last result, for example **Last quiz: 2 of 5 right**.
- When you open a study block for that exam, it lists **Topics to review**, weakest first.

Your next study session starts where you are weakest.

## 9. Keep Cue up to date

- **Sync** whenever your courses change. Cue only opens **Check what Cue found** when something is new, changed or removed. Otherwise the sync button shows that you are in sync.
- **Mark work done** by tapping its circle on Today, or by tapping it in the Schedule and setting **Status**. A message with **Undo** lets you take it back.
- **Add your own items** with the **+** button on Today or Schedule, for example a study group or an exam Canvas doesn't list.

## Reminders

Cue can remind you when an accepted study block starts and ask **How did it go?** when it ends. The first time you accept a block, Cue asks whether to allow notifications.

Phone notifications may not appear reliably while Cue runs in Expo Go. Every reminder also waits in the inbox behind the **bell** on Today, so you don't miss one. See [Reminders and the inbox](USER_MANUAL.md#reminders-and-the-inbox).

## Next steps

- To learn what each setting does, or what a message means, see the [user's manual](USER_MANUAL.md).
- To see what Cue keeps about you, open Settings and tap **What Cue keeps**.
