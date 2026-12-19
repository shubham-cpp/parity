import type { ExampleResult } from '../example';

// `vite.config.ts` puts the result here when the app is built.
declare const __EXAMPLE__: ExampleResult;
export const example = __EXAMPLE__;
