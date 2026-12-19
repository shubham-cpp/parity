import type { SaveSubmission, SubmissionView } from '@parity/contracts';
import { isConflict, isUnanswered } from '../api';

export type SaveState =
  | { name: 'saved' | 'saving' }
  | { name: 'failed'; error: unknown }
  /** The stored answers changed meanwhile. `typed` waits until the agent has seen them. */
  | { name: 'held'; typed: SaveSubmission };

interface Options {
  loaded: SubmissionView;
  send: (revision: number, changes: SaveSubmission) => Promise<SubmissionView>;
  load: () => Promise<SubmissionView>;
  /** The reply to the newest change. Replies to older ones are dropped. */
  onReply: (view: SubmissionView) => void;
  /** Somebody else changed the form. `typed` is what is entered here and not saved. */
  onReload: (view: SubmissionView, typed: SaveSubmission) => void;
  onState: (state: SaveState) => void;
}

const running = new Set<Promise<unknown>>();
/** Quotes wait for this, so that they never miss an answer that is still on its way. */
export const allSaved = () => Promise.allSettled(running);

/**
 * Saves what the agent enters. There is never more than one request at a time, and each one names the
 * revision that the one before it returned. So the agent never competes with themselves, and a request
 * that arrives late, or comes from another window, is refused and changes nothing.
 */
export class DraftSaver {
  /** The newest state that the server told us. */
  view: SubmissionView;
  private waiting: SaveSubmission = {};
  /** A request that nobody knows the end of. The stored state has to be loaded before the next one. */
  private unsure: SaveSubmission | undefined;
  private isHeld = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private current: Promise<boolean> | undefined;

  constructor(private readonly options: Options) {
    this.view = options.loaded;
  }

  get isSaved() {
    return isEmpty(this.waiting) && !this.current;
  }

  /** Text waits until the agent stops typing for a moment. */
  change(changes: SaveSubmission, delayMs = 0) {
    this.waiting = merged(this.waiting, changes);
    // While nothing is under way, what is stored is known, and needs no saving again.
    if (!this.current && !this.unsure) this.waiting = missingIn(this.view, this.waiting);
    clearTimeout(this.timer);
    if (this.isSaved) {
      this.isHeld = false;
      this.options.onState({ name: 'saved' });
      return;
    }
    if (this.isHeld) {
      this.hold();
      return;
    }
    this.options.onState({ name: 'saving' });
    this.timer = setTimeout(() => void this.flush(), delayMs);
  }

  /** Saves everything now. False when that failed; the changes are then kept for the next try. */
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    if (this.current) return this.current;
    if (this.isHeld) return Promise.resolve(false);
    if (isEmpty(this.waiting)) return Promise.resolve(true);
    const saving = this.sendAll().finally(() => {
      this.current = undefined;
      running.delete(saving);
    });
    this.current = saving;
    running.add(saving);
    return saving;
  };

  /**
   * The page is being closed, so nothing can wait for a reply. If one is still missing, this counts on
   * it: should that request fail, this one is refused as well, and nothing wrong is stored.
   */
  flushAtEnd = () => {
    if (!this.current || isEmpty(this.waiting)) void this.flush();
    else this.options.send(this.view.revision + 1, this.waiting).catch(() => undefined);
  };

  /** The agent has seen what changed, and wants to save their own answers or to drop them. */
  settle(keepTyped: boolean): Promise<boolean> {
    this.isHeld = false;
    if (!keepTyped) this.waiting = {};
    this.options.onState({ name: keepTyped ? 'saving' : 'saved' });
    return this.flush();
  }

  private async sendAll(): Promise<boolean> {
    while (!isEmpty(this.waiting)) {
      if (this.unsure) {
        if (!(await this.findOut(this.unsure))) return false;
        continue;
      }
      const { revision } = this.view;
      const changes = this.waiting;
      this.waiting = {};
      try {
        this.view = await this.options.send(revision, changes);
        if (isEmpty(this.waiting)) this.options.onReply(this.view);
      } catch (error) {
        // What was entered meanwhile is newer.
        this.waiting = merged(changes, this.waiting);
        if (isConflict(error) || isUnanswered(error)) {
          this.unsure = changes;
          if (!(await this.findOut(changes))) return false;
          if (this.view.revision !== revision) continue;
        }
        this.options.onState({ name: 'failed', error });
        return false;
      }
    }
    this.options.onState({ name: 'saved' });
    return true;
  }

  /** Loads what is stored now. False when the agent has to look at it, or when it cannot be loaded. */
  private async findOut(sent: SaveSubmission): Promise<boolean> {
    const before = this.view;
    try {
      this.view = await this.options.load();
    } catch (error) {
      this.options.onState({ name: 'failed', error });
      return false;
    }
    this.unsure = undefined;
    // Nothing arrived. Should it still come, then either it or the next try is refused.
    if (this.view.revision === before.revision) return true;

    const isOurs =
      this.view.revision === before.revision + 1 && isSame(this.view, applied(before, sent));
    this.waiting = missingIn(this.view, this.waiting);
    if (isOurs) {
      if (isEmpty(this.waiting)) this.options.onReply(this.view);
      return true;
    }
    this.options.onReload(this.view, this.waiting);
    if (isEmpty(this.waiting)) return true;
    this.hold();
    return false;
  }

  private hold() {
    this.isHeld = true;
    this.options.onState({ name: 'held', typed: this.waiting });
  }
}

type Saved = Pick<SubmissionView, 'answers' | 'currentPremiumCents'>;

const merged = (older: SaveSubmission, newer: SaveSubmission): SaveSubmission => ({
  ...older,
  ...newer,
  ...((older.answers ?? newer.answers) && { answers: { ...older.answers, ...newer.answers } }),
});

const isEmpty = (changes: SaveSubmission) => Object.keys(changes).length === 0;

/** The changes that are not stored yet. */
function missingIn(saved: Saved, { answers = {}, currentPremiumCents }: SaveSubmission) {
  const missing = Object.entries(answers).filter(
    ([id, answer]) => (saved.answers[id] ?? null) !== answer,
  );
  const changes: SaveSubmission = {};
  if (missing.length > 0) changes.answers = Object.fromEntries(missing);
  if (currentPremiumCents !== undefined && currentPremiumCents !== saved.currentPremiumCents) {
    changes.currentPremiumCents = currentPremiumCents;
  }
  return changes;
}

const applied = (saved: Saved, changes: SaveSubmission) => ({
  answers: { ...saved.answers, ...changes.answers },
  currentPremiumCents:
    changes.currentPremiumCents === undefined
      ? saved.currentPremiumCents
      : changes.currentPremiumCents,
});

function isSame(saved: Saved, expected: ReturnType<typeof applied>): boolean {
  const ids = Object.keys({ ...saved.answers, ...expected.answers });
  return (
    saved.currentPremiumCents === expected.currentPremiumCents &&
    ids.every((id) => (saved.answers[id] ?? null) === (expected.answers[id] ?? null))
  );
}
