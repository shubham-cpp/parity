import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Extracted, Origin } from '@parity/contracts';
import { extractFrom, openRouterReader, readPolicy, ReaderError } from '@parity/reading';
import type { PolicyReader, Usage } from '@parity/reading';
import type { Sample } from '@parity/samples';

import { ENV } from '../env.js';
import type { Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits, today } from '../session/limits.js';

type WhyRecorded = Extract<Origin, { kind: 'recorded' }>['because'];
type WhyNotLive = Exclude<WhyRecorded, 'prepared'>;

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
    const onUsage = (usage: Usage) => {
      this.logger.log(`Live reading used ${JSON.stringify(usage)}`);
    };
    this.reader = env.OPENROUTER_API_KEY
      ? openRouterReader(env.OPENROUTER_API_KEY, { onUsage })
      : undefined;
  }

  async read(workspaceId: string, pages: string[], sample?: Sample): Promise<Reading> {
    const live = await this.readLive(workspaceId, pages);
    return typeof live === 'string' ? recorded(live, pages, sample) : live;
  }

  /**
   * The stored result when no live reading can start, so that nobody waits for one. Null when one
   * can. Only `read` uses up a live reading.
   */
  async withoutLive(
    workspaceId: string,
    pages: string[],
    sample?: Sample,
  ): Promise<Reading | null> {
    const { limits, env } = this;
    let because: WhyNotLive;
    if (!this.reader) because = 'no_key';
    else if (await limits.isUsedUp(`live:${workspaceId}`, env.LIVE_READINGS_PER_WORKSPACE)) {
      because = 'workspace_limit';
    } else if (await limits.isUsedUp(`live:${today()}`, env.LIVE_READINGS_PER_DAY)) {
      because = 'daily_limit';
    } else return null;
    return recorded(because, pages, sample);
  }

  /** The stored result of a sample, also when a live reading could start. */
  prepared(pages: string[], sample: Sample): Reading {
    return recorded('prepared', pages, sample);
  }

  /** A reading, or the reason why there is none. */
  private async readLive(workspaceId: string, pages: string[]): Promise<Reading | WhyNotLive> {
    const { reader, limits, env } = this;
    if (!reader) return 'no_key';
    // The workspace comes first, so that one visitor cannot use up the day for everyone.
    if (!(await limits.take(`live:${workspaceId}`, env.LIVE_READINGS_PER_WORKSPACE))) {
      return 'workspace_limit';
    }
    if (!(await limits.take(`live:${today()}`, env.LIVE_READINGS_PER_DAY))) {
      await limits.giveBack(`live:${workspaceId}`); // nothing was read for it
      return 'daily_limit';
    }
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

function recorded(because: WhyRecorded, pages: string[], sample?: Sample): Reading {
  if (!sample) {
    throw new ApiException(
      503,
      'NO_READER',
      'This policy cannot be read right now, and only the sample policies have a stored result. Try again later, or use a sample.',
    );
  }
  const { id, recording } = sample;
  const extracted = extractFrom(recording.output, pages);
  if (!extracted) throw new Error(`The recorded result of ${id} is not valid`);
  return { origin: { kind: 'recorded', because, model: recording.model }, extracted };
}
