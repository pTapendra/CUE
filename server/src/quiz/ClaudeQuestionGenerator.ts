import Anthropic from "@anthropic-ai/sdk";
import { QuestionServiceError, type GeneratedQuestion, type Passage, type QuestionGenerator } from "./QuestionGenerator.js";

type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Reply = Anthropic.Beta.Messages.BetaMessage;

/** The part of the Anthropic client this adapter uses; tests give a fake. */
export interface ClaudeMessages {
  create(body: CreateParams, options?: { signal?: AbortSignal; timeout?: number; maxRetries?: number }): Promise<Reply>;
}

export interface ClaudeSettings {
  /** From CUE_QUESTION_API_KEY only. */
  apiKey: string;
  model: string;
  /** The instructions, read from the configured prompt file. */
  prompt: string;
  timeoutMs: number;
}

/** The JSON the reply must follow. Lengths and ranges are checked by Cue's own source check. */
export const QUESTIONS_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          quote: { type: "string" },
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          correctIndex: { type: "integer" },
          explanation: { type: "string" },
        },
        required: ["label", "quote", "prompt", "options", "correctIndex", "explanation"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
} as const;

/**
 * Questions from Claude (Anthropic API). Only the configured prompt, the labelled passages and the number
 * of questions are sent (N3). A refusal, a cut-off reply, an API error or a reply that isn't the expected
 * JSON is a `QuestionServiceError`, which the Quiz Runner shows as "try again".
 */
export class ClaudeQuestionGenerator implements QuestionGenerator {
  readonly name = "claude" as const;
  private readonly messages: ClaudeMessages;

  constructor(
    private readonly settings: ClaudeSettings,
    messages?: ClaudeMessages,
  ) {
    // The key is given explicitly, so the SDK never falls back to ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or a
    // saved login: a developer's own credentials can't send a student's material by accident. The address is
    // fixed for the same reason (ANTHROPIC_BASE_URL is not read).
    this.messages =
      messages ?? new Anthropic({ apiKey: settings.apiKey, baseURL: "https://api.anthropic.com", maxRetries: 1 }).beta.messages;
  }

  async generate(passages: Passage[], count: number, signal: AbortSignal): Promise<GeneratedQuestion[]> {
    let reply: Reply;
    try {
      reply = await this.messages.create(this.request(passages, count), { signal, timeout: this.settings.timeoutMs, maxRetries: 1 });
    } catch (err) {
      if (err instanceof Anthropic.APIError) throw new QuestionServiceError(`API error ${err.status ?? "(no status)"}`);
      throw new QuestionServiceError(err instanceof Error ? err.name : "request failed");
    }
    if (reply.stop_reason === "refusal") throw new QuestionServiceError(`refused (${reply.stop_details?.category ?? "no category"})`);
    if (reply.stop_reason === "max_tokens") throw new QuestionServiceError("the reply was cut off");
    const text = reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new QuestionServiceError("the reply wasn't JSON");
    }
    const questions = (parsed as { questions?: unknown })?.questions;
    if (!Array.isArray(questions)) throw new QuestionServiceError("the reply had no questions");
    // Each question is checked against the passages by the Quiz Runner.
    return questions as GeneratedQuestion[];
  }

  /** The whole request: the prompt, the passages under their labels, and how many questions. Nothing else. */
  request(passages: Passage[], count: number): CreateParams {
    const material = passages.map((p) => `<passage label="${p.label}">\n${escape(p.text)}\n</passage>`).join("\n\n");
    return {
      model: this.settings.model,
      max_tokens: 16_000,
      system: this.settings.prompt,
      messages: [{ role: "user", content: `${material}\n\nWrite ${count} questions.` }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: QUESTIONS_SCHEMA } },
      // A safety decline in some categories is retried on another Claude model, still with only this request.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    };
  }
}

/** Keeps a passage from closing its own element early. */
function escape(text: string): string {
  return text.replace(/<\/passage>/gi, "</ passage>");
}
