import type { ScheduleService } from "../schedule/ScheduleService.js";
import { PLANNER_DEFAULTS, type PlannerConfig } from "./config.js";
import { DefaultStrategy } from "./DefaultStrategy.js";
import type { PlannerRepository } from "./PlannerRepository.js";
import { localDateOf } from "./time.js";
import { blocksToRemove } from "./trim.js";
import type { PlannerSettings, PlanningStrategy, Shortfall, StudyWindow } from "./types.js";
import type { LastResult } from "../progress/ProgressRepository.js";
import type { ProgressService } from "../progress/ProgressService.js";

/** A topic an exam's study blocks say to review, with its last quiz result. */
export interface ReviewTopic {
  id: string;
  name: string;
  lastResult: LastResult;
}

export interface PlannerOptions {
  strategy?: PlanningStrategy;
  /** Quiz results, for the topics an exam's blocks say to review; without it they list none. */
  progress?: ProgressService;
  now?: () => Date;
  config?: PlannerConfig;
}

/**
 * Planner (UC2): keeps each student's study-block suggestions up to date.
 * Wiring is the caller's job: `schedule.onChange((id) => planner.replan(id))`.
 */
export class PlannerService {
  private readonly strategy: PlanningStrategy;
  private readonly now: () => Date;
  private readonly progress: ProgressService | null;
  private readonly config: PlannerConfig;

  constructor(
    private readonly repo: PlannerRepository,
    private readonly schedule: ScheduleService,
    opts: PlannerOptions = {},
  ) {
    this.config = opts.config ?? PLANNER_DEFAULTS;
    this.strategy = opts.strategy ?? new DefaultStrategy(this.config);
    this.now = opts.now ?? (() => new Date());
    this.progress = opts.progress ?? null;
  }

  /**
   * The topics each exam's study blocks say to review (R7, R3): the exam's topics that have a quiz result,
   * weakest first, each with its last result. `examTopics` gives each exam's topics (those with material
   * for it); an exam with no results gets an empty list.
   */
  reviewTopics(studentId: string, examTopics: Map<string, { id: string; name: string }[]>): Map<string, ReviewTopic[]> {
    const out = new Map<string, ReviewTopic[]>();
    for (const [examId, topics] of examTopics) {
      const weak = this.progress ? this.progress.weakTopics(studentId, topics) : [];
      out.set(
        examId,
        weak.filter((t) => t.lastResult !== null).map((t) => ({ id: t.id, name: t.name, lastResult: t.lastResult! })),
      );
    }
    return out;
  }

  getSettings(studentId: string): { timeZone: string | null; dailyLimitMinutes: number; windows: StudyWindow[] } {
    const saved = this.repo.get(studentId);
    if (!saved) {
      return { timeZone: null, dailyLimitMinutes: this.config.dailyLimitMinutes, windows: this.config.windows };
    }
    return { timeZone: saved.timeZone, dailyLimitMinutes: saved.dailyLimitMinutes, windows: saved.windows };
  }

  saveSettings(studentId: string, s: PlannerSettings): void {
    this.repo.save(studentId, s);
    this.replan(studentId);
  }

  /** Replaces the student's suggestions and drops accepted blocks that no longer fit. Needs a saved time zone. */
  replan(studentId: string): void {
    const saved = this.repo.get(studentId);
    if (!saved) return;
    const settings: PlannerSettings = {
      timeZone: saved.timeZone,
      dailyLimitMinutes: saved.dailyLimitMinutes,
      windows: saved.windows,
    };
    const now = this.now();
    const { items, busy, accepted, rejected } = this.schedule.planningSnapshot(studentId);
    const removeAccepted = blocksToRemove(now, items, accepted);
    const removed = new Set(removeAccepted);
    const { proposed, shortfalls } = this.strategy.plan({
      now,
      settings,
      items,
      busy,
      accepted: accepted.filter((block) => !removed.has(block.id)),
      rejected,
    });
    this.schedule.applyPlan(studentId, { proposed, removeAccepted });
    this.repo.recordPlan(studentId, localDateOf(now, settings.timeZone), shortfalls);
  }

  /** Re-plans when the last plan was made on an earlier local day. */
  replanIfNewDay(studentId: string): void {
    const saved = this.repo.get(studentId);
    if (!saved) return;
    if (saved.lastPlannedOn !== localDateOf(this.now(), saved.timeZone)) this.replan(studentId);
  }

  /** What the last plan could not fit, for items whose deadline is still ahead. */
  shortfalls(studentId: string): Shortfall[] {
    const now = this.now().getTime();
    return (this.repo.get(studentId)?.shortfalls ?? []).filter((s) => Date.parse(s.dueAt) > now);
  }
}
