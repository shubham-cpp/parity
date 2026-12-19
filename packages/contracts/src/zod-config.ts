import { z } from 'zod';

// Zod speeds up parsing with generated code, which the web app's Content-Security-Policy blocks.
// It decides when a schema is created, so this must be imported before any schema.
z.config({ jitless: true });
