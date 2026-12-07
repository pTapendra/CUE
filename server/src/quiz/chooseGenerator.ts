import { readFileSync } from "node:fs";
import type { QuestionSettings } from "../config.js";
import { ClaudeQuestionGenerator, type ClaudeMessages } from "./ClaudeQuestionGenerator.js";
import { OfflineQuestionGenerator } from "./OfflineQuestionGenerator.js";
import type { QuestionGenerator } from "./QuestionGenerator.js";
import { QUIZ_DEFAULTS } from "./QuizService.js";

/**
 * Claude when CUE_QUESTION_API_KEY is set, with the prompt read once from its file; otherwise the offline
 * generator, so the app and the demo work without a key.
 */
export function chooseGenerator(
  settings: Pick<QuestionSettings, "apiKey" | "model" | "promptFile">,
  deps: { readFile?: (path: string) => string; messages?: ClaudeMessages } = {},
): QuestionGenerator {
  if (!settings.apiKey) return new OfflineQuestionGenerator();
  const prompt = (deps.readFile ?? ((p) => readFileSync(p, "utf8")))(settings.promptFile).trim();
  if (prompt === "") throw new Error(`The question prompt file is empty: ${settings.promptFile}`);
  return new ClaudeQuestionGenerator(
    { apiKey: settings.apiKey, model: settings.model, prompt, timeoutMs: QUIZ_DEFAULTS.timeoutMs },
    deps.messages,
  );
}
