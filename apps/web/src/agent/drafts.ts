import type { SaveSubmission, SubmissionView } from '@parity/contracts';

export type SaveState = 'saved' | 'saving' | 'failed';

interface Options {
  send: (changes: SaveSubmission) => Promise<SubmissionView>;
  /** The reply to the newest change. Replies to older ones are dropped. */
  onReply: (view: SubmissionView) => void;
  onState: (state: SaveState, error?: unknown) => void;
}

const running = new Set<Promise<unknown>>();
/** Quotes wait for this, so that they never miss an answer that is still on its way. */
export const allSaved = () => Promise.allSettled(running);

/**
 * Saves what the agent enters. There is never more than one request at a time, so a slow old one
 * cannot arrive after a newer one. Changes made meanwhile go together in the next request.
 */
export class DraftSaver {
  /** The newest reply. */
  reply: SubmissionView | undefined;
  private waiting: SaveSubmission = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private current: Promise<boolean> | undefined;

  constructor(private readonly options: Options) {}

  /** Text waits until the agent stops typing for a moment. */
  change(changes: SaveSubmission, delayMs = 0) {
    this.waiting = merged(this.waiting, changes);
    this.options.onState('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delayMs);
  }

  /** Saves everything now. False when that failed; the changes are then kept for the next try. */
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    if (this.current) return this.current;
    if (isEmpty(this.waiting)) return Promise.resolve(true);
    const saving = this.sendAll().finally(() => {
      this.current = undefined;
      running.delete(saving);
    });
    this.current = saving;
    running.add(saving);
    return saving;
  };

  private async sendAll(): Promise<boolean> {
    while (!isEmpty(this.waiting)) {
      const changes = this.waiting;
      this.waiting = {};
      try {
        const view = await this.options.send(changes);
        if (isEmpty(this.waiting)) {
          this.reply = view;
          this.options.onReply(view);
        }
      } catch (error) {
        // What was entered meanwhile is newer.
        this.waiting = merged(changes, this.waiting);
        this.options.onState('failed', error);
        return false;
      }
    }
    this.options.onState('saved');
    return true;
  }
}

const merged = (older: SaveSubmission, newer: SaveSubmission): SaveSubmission => ({
  ...older,
  ...newer,
  ...((older.answers ?? newer.answers) && { answers: { ...older.answers, ...newer.answers } }),
});

const isEmpty = (changes: SaveSubmission) => Object.keys(changes).length === 0;
