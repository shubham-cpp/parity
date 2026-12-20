import type { ExampleResult } from '../example';

// `vite.config.ts` puts the result here when the app is built.
declare const __EXAMPLE__: ExampleResult;
export const example = __EXAMPLE__;

/** A line of the same client's policy, as it stands there. */
export const policyWords = { text: 'Equipment breakdown Included', page: 2 };
