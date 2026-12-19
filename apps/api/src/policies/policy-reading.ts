import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Extracted, Origin } from '@parity/contracts';
import {
  extractFrom,
  geminiReader,
  readPolicy,
  ReaderError,
  type PolicyReader,
} from '@parity/reading';
import type { Sample } from '@parity/samples';
import { ENV, type Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits, today } from '../session/limits.js';

type WhyNotLive = Extract<Origin, { kind: 'recorded' }>['because'];

export interface Reading {
  origin: Origin;
  extracted: Extracted;
}

/** Reads a policy with the model, or falls back to the stored result of a sample. */
@Injectable()
export class PolicyReading {
  private readonly logger = new Logger(PolicyReading.name);
  private readonly reader: PolicyReader | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly limits: Limits,
  ) {
    this.reader = env.GEMINI_API_KEY
      ? geminiReader(env.GEMINI_API_KEY, env.GEMINI_MODEL)
      : undefined;
  }

  async read(workspaceId: string, pages: string[], sample?: Sample): Promise<Reading> {
    const live = await this.readLive(workspaceId, pages);
    if (typeof live !== 'string') return live;
    if (!sample) {
      throw new ApiException(
        503,
        'NO_READER',
        'This policy cannot be read right now, and only the sample policies have a stored result. Try again later, or use a sample.',
      );
    }
    return recorded(sample, pages, live);
  }

  /** A reading, or the reason why there is none. */
  private async readLive(workspaceId: string, pages: string[]): Promise<Reading | WhyNotLive> {
    const { reader, limits, env } = this;
    if (!reader) return 'no_key';
    // The workspace comes first, so that one visitor cannot use up the day for everyone.
    if (!(await limits.take(`live:${workspaceId}`, env.LIVE_READINGS_PER_WORKSPACE))) {
      return 'workspace_limit';
    }
    if (!(await limits.take(`live:${today()}`, env.LIVE_READINGS_PER_DAY))) return 'daily_limit';
    try {
      const { extracted } = await readPolicy(reader, pages);
      return { origin: { kind: 'live', model: reader.model }, extracted };
    } catch (error) {
      if (!(error instanceof ReaderError)) throw error;
      this.logger.warn(`Live reading failed: ${error.message}`);
      return 'reader_failed';
    }
  }
}

function recorded({ id, recording }: Sample, pages: string[], because: WhyNotLive): Reading {
  const extracted = extractFrom(recording.output, pages);
  if (!extracted) throw new Error(`The recorded result of ${id} is not valid`);
  const { author } = recording;
  const model = recording.author === 'model' ? recording.model : null;
  return { origin: { kind: 'recorded', because, author, model }, extracted };
}
