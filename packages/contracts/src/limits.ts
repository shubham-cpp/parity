// The limits that the web app shows beside its fields. Nothing here imports zod, so the web app can
// import them from `@parity/contracts/limits` without shipping the schemas.

/** One billion dollars, for every amount that anybody enters. Far above any real one. */
export const maxCents = 1_000_000_000_00;

/** The most that a policy can state. Far above any real one, so more is a mistake. */
export const maxStated = {
  money: maxCents,
  months: 120,
  hours: 8_760, // a year
} as const;

export const pdfLimits = { bytes: 2 * 1024 * 1024, pages: 15 } as const;

/** What the agent and the client can write to each other. */
export const noteLength = 500;

/** Long enough for a short sentence. Nobody can check that it is a good one. */
export const reasonLength = { min: 10, max: 500 } as const;

/** How far ahead a new policy can start. */
export const maxDaysAhead = 90;
