import { z } from 'zod';

/**
 * A day on the calendar, such as `2027-03-01`, and never a moment. Days in this form sort as text. The
 * agent and the server may be in different time zones, so the server only refuses a day that is wrong
 * everywhere on earth. The page offers the days of the agent's own calendar.
 */
export const startDaySchema = z.iso.date();

/** How far ahead a new policy can start. */
export const maxDaysAhead = 90;

/** Today, `hours` ahead of UTC. A day begins first at UTC+14 and ends last at UTC-12. */
const todayAt = (hours: number, now: number) =>
  new Date(now + hours * 60 * 60 * 1000).toISOString().slice(0, 10);

/** The first and the last day that the server takes. */
export const startDays = (now = Date.now()) => ({
  first: todayAt(-12, now),
  last: todayAt(14 + maxDaysAhead * 24, now),
});
