import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { CanvasLoginSettings } from "./canvas/CanvasLogin.js";

export interface Config {
  port: number;
  databaseFile: string;
  /** 32-byte key used to encrypt Canvas tokens at rest. */
  secretKey: Buffer;
  /** Set when the three CUE_CANVAS_* variables are; null turns login off. */
  canvasLogin: CanvasLoginSettings | null;
  questions: QuestionSettings;
}

/** Limits for quizzes on request (R6). */
export interface QuestionSettings {
  /** Characters of material sent for one quiz. */
  maxChars: number;
  /** Questions in one quiz. */
  maxPerQuiz: number;
  /** Quizzes a student may make in one day. */
  maxPerDay: number;
  /** The Anthropic API key for questions from Claude; null makes practice questions offline. */
  apiKey: string | null;
  model: string;
  /** The file with the instructions for the question service. */
  promptFile: string;
}

export const DEFAULT_QUESTION_MODEL = "claude-sonnet-5-5";
export const DEFAULT_PROMPT_FILE = fileURLToPath(new URL("../config/question-prompt.md", import.meta.url));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let secretKey: Buffer;
  if (env.CUE_SECRET_KEY) {
    secretKey = Buffer.from(env.CUE_SECRET_KEY, "base64");
    if (secretKey.length !== 32) {
      throw new Error("CUE_SECRET_KEY must be 32 bytes, base64-encoded");
    }
  } else {
    // Development only: a random key means that after a restart stored Canvas tokens become
    // unreadable, and every account is unlinked from its Canvas login (the key also keys the
    // identity hash): the next login opens a new, empty account and the old data can't be reached.
    console.warn(
      "CUE_SECRET_KEY is not set; using a temporary key for this run. After a restart, saved Canvas tokens " +
        "can't be read and every account is unlinked from its Canvas login: the next login opens a new, empty account.",
    );
    secretKey = randomBytes(32);
  }

  return {
    canvasLogin: loadLoginSettings(env),
    questions: {
      maxChars: positiveInt(env, "CUE_QUESTION_MAX_CHARS", 30_000),
      maxPerQuiz: positiveInt(env, "CUE_QUESTION_MAX_PER_QUIZ", 10),
      maxPerDay: positiveInt(env, "CUE_QUESTION_MAX_PER_DAY", 20),
      // Only this variable: ANTHROPIC_API_KEY is never used, so a developer's own key can't send material.
      apiKey: env.CUE_QUESTION_API_KEY?.trim() || null,
      model: env.CUE_QUESTION_MODEL?.trim() || DEFAULT_QUESTION_MODEL,
      promptFile: env.CUE_QUESTION_PROMPT_FILE?.trim() || DEFAULT_PROMPT_FILE,
    },
    port: Number(env.PORT ?? 3000),
    databaseFile: env.CUE_DB_FILE ?? "cue.db",
    secretKey,
  };
}

const LOGIN_VARIABLES = ["CUE_CANVAS_URL", "CUE_CANVAS_CLIENT_ID", "CUE_CANVAS_CLIENT_SECRET"] as const;

function loadLoginSettings(env: NodeJS.ProcessEnv): CanvasLoginSettings | null {
  const missing = LOGIN_VARIABLES.filter((name) => !env[name]);
  if (missing.length === LOGIN_VARIABLES.length) return null;
  if (missing.length > 0) {
    throw new Error(`Canvas login needs all of ${LOGIN_VARIABLES.join(", ")}; missing ${missing.join(", ")}`);
  }
  return {
    canvasUrl: env.CUE_CANVAS_URL!.trim().replace(/\/+$/, ""),
    clientId: env.CUE_CANVAS_CLIENT_ID!,
    clientSecret: env.CUE_CANVAS_CLIENT_SECRET!,
  };
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a whole number of at least 1`);
  return n;
}
