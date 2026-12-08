import { networkInterfaces } from "node:os";
import { AccountRepository } from "./accounts/AccountRepository.js";
import { AccountService } from "./accounts/AccountService.js";
import { createApp } from "./api/app.js";
import { HttpCanvasLogin } from "./canvas/HttpCanvasLogin.js";
import { HttpCanvasClient } from "./canvas/HttpCanvasClient.js";
import { CanvasReaderRepository } from "./canvasReader/CanvasReaderRepository.js";
import { CanvasReaderService } from "./canvasReader/CanvasReaderService.js";
import { loadConfig } from "./config.js";
import { MaterialRepository } from "./materials/MaterialRepository.js";
import { MaterialService } from "./materials/MaterialService.js";
import { openDb } from "./db.js";
import { PLANNER_DEFAULTS } from "./planner/config.js";
import { PlannerRepository } from "./planner/PlannerRepository.js";
import { PlannerService } from "./planner/PlannerService.js";
import { ProgressRepository } from "./progress/ProgressRepository.js";
import { ProgressService } from "./progress/ProgressService.js";
import { chooseGenerator } from "./quiz/chooseGenerator.js";
import { QuizRepository } from "./quiz/QuizRepository.js";
import { QuizService } from "./quiz/QuizService.js";
import { ReminderRepository } from "./reminders/ReminderRepository.js";
import { ReminderService } from "./reminders/ReminderService.js";
import { ScheduleRepository } from "./schedule/ScheduleRepository.js";
import { ScheduleService } from "./schedule/ScheduleService.js";

// Load server/.env when it exists (Node 22+). Real environment variables win.
try {
  process.loadEnvFile();
} catch {
  // no .env file: use the environment as it is
}

const config = loadConfig();
const db = openDb(config.databaseFile);

const schedule = new ScheduleService(new ScheduleRepository(db), {
  defaultStudyMinutes: PLANNER_DEFAULTS.studyMinutes,
  blockMinutes: PLANNER_DEFAULTS.blockMinutes,
});
const progress = new ProgressService(new ProgressRepository(db));
const planner = new PlannerService(new PlannerRepository(db), schedule, { progress });
schedule.onChange((id) => planner.replan(id));
const reminders = new ReminderService(new ReminderRepository(db), schedule, { timeZoneOf: (id) => planner.getSettings(id).timeZone });
schedule.onSaved((id) => reminders.rebuild(id));
const accounts = new AccountService(new AccountRepository(db), config.secretKey);
const canvasReader = new CanvasReaderService(
  new CanvasReaderRepository(db),
  schedule,
  (baseUrl, token) => new HttpCanvasClient(baseUrl, token),
  {
    secretKey: config.secretKey,
    accounts,
    allowInsecureUrls: process.env.CUE_ALLOW_INSECURE_CANVAS === "1",
    login: config.canvasLogin ? new HttpCanvasLogin(config.canvasLogin) : null,
  },
);

const materials = new MaterialService(new MaterialRepository(db), schedule);

const generator = chooseGenerator(config.questions);
console.log(generator.name === "claude" ? `Quiz questions from ${config.questions.model}` : "Quiz questions made offline (CUE_QUESTION_API_KEY is not set)");
const quizzes = new QuizService(new QuizRepository(db), materials, schedule, generator, progress, {
  timeZoneOf: (id) => planner.getSettings(id).timeZone,
  maxChars: config.questions.maxChars,
  maxPerDay: config.questions.maxPerDay,
});

const app = createApp({ accounts, canvasReader, schedule, planner, materials, quizzes, progress, reminders }, { maxQuestionsPerQuiz: config.questions.maxPerQuiz });

app.listen(config.port, () => {
  console.log(`Cue server listening on http://localhost:${config.port}`);
  // The addresses a phone on the same network can use (the app finds one by itself; these help when it doesn't).
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => `http://${i!.address}:${config.port}`);
  if (lan.length > 0) console.log(`From a phone on the same network: ${lan.join("  or  ")}  (check: add /health)`);
});
