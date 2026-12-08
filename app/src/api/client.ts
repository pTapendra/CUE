import { checkServer, type ServerProblem } from '../serverAddress';
import type {
  AnswerMarked,
  CanvasFile,
  CanvasLoginStart,
  FlagReason,
  ConnectionStatus,
  Course,
  ImportResult,
  Item,
  ItemInput,
  ItemStatus,
  Material,
  MaterialDetail,
  MaterialInput,
  MaterialSaved,
  Overview,
  PlannerSettings,
  QuizResult,
  QuizStarted,
  ReminderList,
  ReminderSettings,
  SyncCounts,
  SyncPreview,
  Topic,
  TopicSummary,
  Week,
} from './types';

/** Where the app keeps its anonymous device token. */
export interface TokenStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const TOKEN_KEY = 'cue.deviceToken';

/**
 * What a change saved through the client may affect: `schedule` (items, blocks, study times, a confirmed sync, or
 * reminders), or `account` (the phone now uses another account, or none).
 */
export type ApiChange = { kind: 'schedule'; method: string; path: string } | { kind: 'account' };

/** Requests whose success can change the student's reminders. */
const SCHEDULE_CHANGES = /^\/api\/(blocks|items|canvas\/sync\/confirm|planner\/settings|reminders)(\/|$)/;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Messages a student can act on, keyed by the server's error codes. */
export function friendlyMessage(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'canvas_token_rejected':
        return "Canvas no longer accepts Cue's access. Connect again.";
      case 'login_expired':
        return 'The login took too long. Please try again.';
      case 'canvas_login_failed':
        return "Canvas didn't complete the login. Please try again.";
      case 'canvas_not_connected':
        return 'Connect your Canvas account first.';
      case 'invalid_canvas_url':
        return err.message;
      case 'canvas_unavailable':
        return 'Canvas is not responding right now. Your saved schedule is still here.';
      case 'sync_expired':
        return 'That sync is out of date. Please sync again.';
      case 'block_move_invalid':
        return err.message;
      case 'invalid_request':
        return 'Some details are not valid. Please check and try again.';
      case 'unreadable_file':
      case 'file_too_large':
      case 'already_added':
      case 'canvas_file_locked':
      case 'canvas_file_gone':
      case 'not_canvas_course':
        return err.message;
      case 'topic_exists':
        return 'This course already has a topic with that name.';
      case 'quiz_limit':
      case 'questions_unavailable':
        return err.message;
      case 'already_answered':
        return 'This question has already been answered.';
      case 'invalid_quiet_hours':
        return err.message;
      default:
        return err.message || 'Something went wrong.';
    }
  }
  return 'Cannot reach the Cue server. Check your connection and try again.';
}

/**
 * Talks to the Cue server's API layer. The app never talks to Canvas directly:
 * the Canvas token goes to the server once, and the server keeps it.
 */
export class ApiClient {
  private token: string | null = null;
  /**
   * Counts changes of the device token: a login adopting one, the phone forgetting its own, a new account.
   * Work that started before a change doesn't overwrite the token after it.
   */
  private generation = 0;
  /** The `ensureAccount` running now, shared by everyone who asks during the same generation. */
  private loading: { generation: number; done: Promise<void> } | null = null;
  private readonly changeListeners = new Set<(change: ApiChange) => void>();

  /** The address worked out for this phone (see config.ts); `useServer` can replace it. */
  readonly automaticUrl: string;
  private baseUrl: string;

  constructor(
    baseUrl: string,
    /** Where the device token is kept; the app keeps its small preferences there too (see prefs.ts). */
    readonly store: TokenStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.automaticUrl = this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  /** The Cue server this client talks to now. */
  get serverUrl(): string {
    return this.baseUrl;
  }

  /**
   * Talks to `url` from now on, or to the automatic address again with null. The device token stays: it still works
   * on the same server reached another way (Wi-Fi, a tunnel or a cable), and another server answers 401, which
   * starts a new account there (see `send`).
   */
  useServer(url: string | null): void {
    this.baseUrl = url ?? this.automaticUrl;
  }

  /** Whether Cue's server answers at `url` (the current one by default); null means it does. */
  checkServer(url: string = this.baseUrl): Promise<ServerProblem | null> {
    return checkServer(url, this.fetchImpl);
  }

  /**
   * Loads the device token, creating an anonymous account on first launch. Callers at the same time share
   * one request. If the token changes meanwhile (a login adopted one), that token stays and the result is dropped.
   */
  ensureAccount(): Promise<void> {
    if (this.loading?.generation !== this.generation) {
      const generation = this.generation;
      const done = this.loadOrCreate(generation).finally(() => {
        if (this.loading?.done === done) this.loading = null;
      });
      this.loading = { generation, done };
    }
    return this.loading.done;
  }

  private async loadOrCreate(generation: number): Promise<void> {
    const stored = await this.store.getItem(TOKEN_KEY);
    if (this.generation !== generation) return;
    this.token = stored;
    if (stored) return;
    const res = await this.raw('POST', '/api/devices', undefined, false);
    if (this.generation !== generation) return;
    this.token = (res as { deviceToken: string }).deviceToken;
    this.generation++;
    await this.store.setItem(TOKEN_KEY, this.token);
  }

  /**
   * Calls `listener` after each saved change that can affect reminders, and whenever the phone changes account.
   * Returns a function that stops it.
   */
  onChange(listener: (change: ApiChange) => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private announce(change: ApiChange): void {
    for (const listener of [...this.changeListeners]) listener(change);
  }

  getConnection() {
    return this.call<ConnectionStatus>('GET', '/api/canvas/connection');
  }

  async connectCanvas(baseUrl: string, token: string): Promise<ConnectionStatus & { switched: boolean }> {
    return this.adopt(await this.call<ConnectionStatus & { deviceToken?: string }>('PUT', '/api/canvas/connection', { baseUrl, token }));
  }

  startCanvasLogin() {
    return this.call<CanvasLoginStart>('POST', '/api/canvas/login');
  }

  async finishCanvasLogin(code: string, state: string): Promise<ConnectionStatus & { switched: boolean }> {
    return this.adopt(
      await this.call<ConnectionStatus & { deviceToken?: string }>('POST', '/api/canvas/login/finish', { code, state }),
    );
  }

  /** Stores the device token a reply carries (the phone switched accounts) and reports whether it did. */
  private async adopt(reply: ConnectionStatus & { deviceToken?: string }): Promise<ConnectionStatus & { switched: boolean }> {
    const { deviceToken, ...status } = reply;
    if (!deviceToken) return { ...status, switched: false };
    this.token = deviceToken;
    this.generation++;
    await this.store.setItem(TOKEN_KEY, deviceToken);
    this.announce({ kind: 'account' });
    return { ...status, switched: true };
  }

  /**
   * Log out: the server forgets this phone. A 401 means it already has. Either way the token is forgotten;
   * any other failure keeps it. It doesn't use `call`, whose 401 recovery would make a new account.
   */
  async logout(): Promise<void> {
    if (!this.token) await this.ensureAccount();
    try {
      await this.raw('DELETE', '/api/device', undefined, true);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err;
    }
    await this.forgetDevice();
  }

  disconnectCanvas() {
    return this.call<void>('DELETE', '/api/canvas/connection');
  }

  previewSync() {
    return this.call<SyncPreview>('POST', '/api/canvas/sync');
  }

  confirmSync(syncId: string, accept: string[], dates: Record<string, string>) {
    return this.call<SyncCounts>('POST', '/api/canvas/sync/confirm', { syncId, accept, dates });
  }

  /** The schedule from `from` up to `to`. */
  getWeek(from: Date, to: Date) {
    const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    return this.call<Week>('GET', `/api/schedule/week?${range}`);
  }

  /** Everything the overview screens show: about 30 days back to 200 days ahead, plus undated items. */
  getOverview() {
    return this.call<Overview>('GET', '/api/schedule/overview');
  }

  /** Deletes the account on the server, then forgets the device token. A failure keeps the token. */
  async deleteAccount(): Promise<void> {
    await this.call<void>('DELETE', '/api/account');
    await this.forgetDevice();
  }

  /** Forgets the stored device token, so the next `ensureAccount()` creates a new account. */
  async forgetDevice(): Promise<void> {
    this.token = null;
    this.generation++;
    this.announce({ kind: 'account' });
    await this.store.removeItem(TOKEN_KEY);
  }

  getPlannerSettings() {
    return this.call<PlannerSettings>('GET', '/api/planner/settings');
  }

  savePlannerSettings(settings: PlannerSettings & { timeZone: string }) {
    return this.call<PlannerSettings>('PUT', '/api/planner/settings', settings);
  }

  acceptBlock(id: string) {
    return this.call<void>('POST', `/api/blocks/${id}/accept`);
  }

  acceptBlocks(from: Date, to: Date) {
    return this.call<{ accepted: number }>('POST', '/api/blocks/accept', {
      from: from.toISOString(),
      to: to.toISOString(),
    });
  }

  rejectBlock(id: string) {
    return this.call<void>('POST', `/api/blocks/${id}/reject`);
  }

  moveBlock(id: string, startsAt: string) {
    return this.call<void>('POST', `/api/blocks/${id}/move`, { startsAt });
  }

  listCourses() {
    return this.call<{ courses: Course[] }>('GET', '/api/courses');
  }

  addItem(input: ItemInput) {
    return this.call<Item>('POST', '/api/items', input);
  }

  updateItem(id: string, input: Partial<ItemInput>) {
    return this.call<Item>('PATCH', `/api/items/${id}`, input);
  }

  setStatus(id: string, status: ItemStatus) {
    return this.call<Item>('PUT', `/api/items/${id}/status`, { status });
  }

  deleteItem(id: string) {
    return this.call<void>('DELETE', `/api/items/${id}`);
  }

  listTopics(courseId: string) {
    return this.call<{ topics: TopicSummary[] }>('GET', `/api/courses/${courseId}/topics`);
  }

  addTopic(courseId: string, name: string) {
    return this.call<Topic>('POST', `/api/courses/${courseId}/topics`, { name });
  }

  renameTopic(id: string, name: string) {
    return this.call<Topic>('PATCH', `/api/topics/${id}`, { name });
  }

  deleteTopic(id: string) {
    return this.call<void>('DELETE', `/api/topics/${id}`);
  }

  getTopic(id: string) {
    return this.call<{ topic: Topic; materials: Material[] }>('GET', `/api/topics/${id}`);
  }

  courseMaterial(courseId: string) {
    return this.call<{ materials: Material[] }>('GET', `/api/courses/${courseId}/material`);
  }

  getMaterial(id: string) {
    return this.call<MaterialDetail>('GET', `/api/materials/${id}`);
  }

  /**
   * Adds material (`id` null) or changes it. The note, the exam and the topic always go with it; a new slide file
   * goes as a multipart upload, sent from the phone's copy of the file.
   */
  saveMaterial(id: string | null, input: MaterialInput) {
    if (id && input.canvasFileId) {
      const { topic, note, examId, canvasFileId } = input;
      return this.call<MaterialSaved>('PATCH', `/api/materials/${id}`, { ...topic, note, examId, canvasFileId });
    }
    const form = new FormData();
    if ('topicId' in input.topic) form.append('topicId', input.topic.topicId);
    else {
      form.append('courseId', input.topic.courseId);
      form.append('topicName', input.topic.topicName);
    }
    form.append('note', input.note);
    form.append('examId', input.examId ?? '');
    if (input.slides) {
      // Expo's fetch reads the file through `bytes`; React Native's own fetch would send the file at `uri`.
      const { uri, name, mimeType: type, bytes } = input.slides;
      form.append('slides', (bytes ? { uri, name, type, bytes } : { uri, name, type }) as unknown as Blob);
    } else if (input.slides === null && id) {
      form.append('removeSlides', '1');
    }
    return this.call<MaterialSaved>(id ? 'PATCH' : 'POST', id ? `/api/materials/${id}` : '/api/materials', form);
  }

  /** The course's files in Canvas that Cue can import; `topicId` marks the ones that topic already has. */
  canvasFiles(courseId: string, topicId: string | null) {
    const query = topicId ? `?topicId=${encodeURIComponent(topicId)}` : '';
    return this.call<{ files: CanvasFile[] }>('GET', `/api/courses/${courseId}/canvas-files${query}`);
  }

  /** Adds each Canvas file as its own material; a note goes only with a single file. */
  importMaterial(input: { topic: MaterialInput['topic']; examId: string | null; note: string | null; canvasFileIds: string[] }) {
    const { topic, ...rest } = input;
    return this.call<{ results: ImportResult[] }>('POST', '/api/materials/import', { ...topic, ...rest });
  }

  startQuiz(input: { courseId: string; examId: string | null; materialIds: string[]; count: number }) {
    return this.call<QuizStarted>('POST', '/api/quizzes', input);
  }

  answerQuestion(quizId: string, questionId: string, choice: number) {
    return this.call<AnswerMarked>('POST', `/api/quizzes/${quizId}/questions/${questionId}/answer`, { choice });
  }

  /** Flags a question so it doesn't count; the reason is optional. */
  flagQuestion(quizId: string, questionId: string, reason: FlagReason | null) {
    return this.call<void>('POST', `/api/quizzes/${quizId}/questions/${questionId}/flag`, { reason });
  }

  quizResult(quizId: string) {
    return this.call<QuizResult>('GET', `/api/quizzes/${quizId}/result`);
  }

  deleteMaterial(id: string) {
    return this.call<void>('DELETE', `/api/materials/${id}`);
  }

  reminders() {
    return this.call<ReminderList>('GET', '/api/reminders');
  }

  saveReminderSettings(settings: Pick<ReminderSettings, 'enabled' | 'quietStart' | 'quietEnd'>) {
    return this.call<{ settings: ReminderSettings }>('PUT', '/api/reminders/settings', settings);
  }

  /** Sets the item's status from a follow-up ("How did it go?"). */
  answerReminder(id: string, status: ItemStatus) {
    return this.call<{ item: Item }>('POST', `/api/reminders/${id}/answer`, { status });
  }

  dismissReminder(id: string) {
    return this.call<void>('POST', `/api/reminders/${id}/dismiss`);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const result = await this.send<T>(method, path, body);
    if (method !== 'GET' && SCHEDULE_CHANGES.test(path)) this.announce({ kind: 'schedule', method, path });
    return result;
  }

  private async send<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.token) await this.ensureAccount();
    const sentWith = this.token;
    try {
      return (await this.raw(method, path, body, true)) as T;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err;
      // The server no longer knows this device (for example, its database was reset): start a fresh
      // anonymous account once and retry. But if the token changed since this request was sent (a login
      // switched accounts, or another request already started over), retry with the current one instead.
      if (this.token === sentWith) await this.forgetDevice();
      // A login may adopt a token while the fresh account is made; ensureAccount then keeps that one.
      if (!this.token) await this.ensureAccount();
      return (await this.raw(method, path, body, true)) as T;
    }
  }

  private async raw(method: string, path: string, body: unknown, auth: boolean): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    // A form sets its own content type, with the boundary between its parts.
    const form = body instanceof FormData;
    if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      });
    } catch (err) {
      // The student only sees "Cannot reach the Cue server"; a developer sees why the request failed.
      if (__DEV__ && process.env.NODE_ENV !== 'test') console.warn(`${method} ${path} failed:`, err);
      throw err;
    }
    if (res.status === 204) return undefined;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(res.status, data.error ?? 'error', data.message ?? `HTTP ${res.status}`);
    }
    return data;
  }
}
