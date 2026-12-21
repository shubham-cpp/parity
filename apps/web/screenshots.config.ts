import { defineConfig } from '@playwright/test';

import tests from './playwright.config.ts';

// `pnpm screenshots` makes the pictures in the README again. It starts the same servers as the tests.
export default defineConfig({ ...tests, testDir: 'screenshots', projects: [{ name: 'readme' }] });
