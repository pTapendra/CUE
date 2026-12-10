# More demo data: a fuller semester

2026-12-09. A small change: demo data, plus one format change in the seed.

## Intent

The demo semester should look like a real one when someone logs in to Cue or to the local Canvas: a full course load, classes on the calendar, quizzes and exams through the term, and lecture material in every course. It feeds demos, manual testing of Cue's planner (which plans study time around timed events) and Import from Canvas.

## Goals

- 5 courses: the 3 of today plus 2 new ones, each with its own new teacher.
- 7 students: the 6 of today plus 1 new one, same email and password pattern. Every student takes every course.
- Every course has:
  - 5 to 10 class meetings (lectures and labs) as timed calendar events, between about a week before and two weeks after the day the seed runs (days -7 to 14), on weekdays, with a room in the title. No two meetings of different courses overlap, since every student takes every course.
  - 2 or 3 quizzes with questions, due on different days.
  - A midterm and a final. Software Engineering keeps its midterm with no date (Cue then asks the student for it), the one case of that in the data.
  - At least one PDF and one PowerPoint file. Software Engineering's and Database Systems' existing files stay as they are (they cover Import cases: in Files and a module, only in a module, locked, hidden Files tab). Applied Statistics, which has none today, gets some.
- The new courses get several assignments through the term, like the existing ones.

## Non-goals

- A whole term of classes, or a repeating-class feature: 5 to 10 meetings per course is enough to look real.
- Syllabus page text: Canvas's syllabus already lists every dated item in its course summary, and Cue doesn't read the syllabus.
- Any change to Cue's app or server.

## Constraints

- Days stay counted from the day the seed runs, inside the term (days -42 to 70). Times and answers stay quoted in the YAML.
- A class meeting's title never contains the words Cue reads as an exam (exam, midterm, final, test); only exams use them.
- Re-running the seed on an existing Canvas adds the new data and changes nothing twice (as today).

## Approaches

1. **Write each meeting, quiz, exam and file as entries in `seed/local-canvas-seed.yml`, and let a course have several quizzes.** Picked: the data stays plain and readable, and the only code change is small.
2. A repeating-class feature in the seed: not worth it for 5 to 10 meetings.
3. A script that generates the data: more code than the data it would make.

## The format change

`quiz:` (one per course) becomes `quizzes:` (a list of the same entries). Its three readers change with it: the Canvas loader (`scripts/local-canvas-seed.rb`), the mock Canvas (`scripts/mock-canvas.mjs`) and the data test in `scripts/local-canvas.test.sh`.

## Tests and docs

The data test checks the new shape: 5 courses, 7 students, every student in every course; each course with 5 to 10 timed class meetings that don't overlap other courses' and don't use exam words, 2 or 3 quizzes, a midterm and a final, and at least one PDF and one PowerPoint file. The README's notes on the demo data (the Mock Canvas section) are updated to match.

## Left to the builder

The new courses' subjects, codes and teachers, the new student's name, and all the written content (lecture text, slides, questions, titles, rooms), as long as it fits the above.
