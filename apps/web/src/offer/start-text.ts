import { dayText } from '../wording';

/** When the new policy starts, and until when the client needs the old one. */
export const startText = (startsOn: string, isBound: boolean) =>
  isBound
    ? `It starts on ${dayText(startsOn)}. Your current policy has to cover you until then, so do not cancel it for an earlier day.`
    : `It starts on ${dayText(startsOn)}, once your agent has confirmed it. Do not cancel your current policy before the new one is confirmed.`;
