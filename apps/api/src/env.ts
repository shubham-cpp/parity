import { z } from 'zod';

const flag = z
  .enum(['true', 'false'], 'must be true or false')
  .default('false')
  .transform((value) => value === 'true');
const limit = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    /** The address to listen on. Every interface when unset, as containers need. */
    HOST: z.string().optional(),
    /** Set by Vercel, which leaves the Swagger page's assets out of its build. */
    VERCEL: z.string().optional(),
    MONGODB_URI: z
      .string('is required')
      .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),

    /** Without a key, the samples show their recorded results. */
    OPENROUTER_API_KEY: z.string().optional(),
    /** Each costs money, for up to two requests. docs/deploy.md has the most that a day can cost. */
    LIVE_READINGS_PER_DAY: limit(200),
    LIVE_READINGS_PER_WORKSPACE: limit(5),
    /** Even if each opened every sample (85 KB), a day of them fits in the 512 MB of Atlas Free. */
    WORKSPACES_PER_HOUR: limit(240),
    /**
     * For local use. The public demo takes only the samples, so that it never receives a real
     * policy.
     */
    ALLOW_ANY_PDF: flag,
    /** For http://localhost only. Some browsers drop a `Secure` cookie there. */
    INSECURE_COOKIE: flag,
  })
  .superRefine((env, context) => {
    // Vercel is the public site, where a local setting must not slip through.
    for (const name of ['ALLOW_ANY_PDF', 'INSECURE_COOKIE'] as const) {
      if (env.VERCEL && env[name]) {
        context.addIssue({ code: 'custom', path: [name], message: 'is for local use only' });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Injection token for the validated environment. */
export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  // `PORT=` in a shell or .env file means "not set". Without this it would become port 0.
  const present = Object.entries(source).filter(([, value]) => value?.trim());
  const result = envSchema.safeParse(Object.fromEntries(present));
  if (!result.success) {
    throw new Error(`Invalid environment variables\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
