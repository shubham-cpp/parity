import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** The address to listen on. Every interface when unset, as containers need. */
  HOST: z.string().optional(),
  /** Set by Vercel, which leaves the Swagger page's assets out of its build. */
  VERCEL: z.string().optional(),
  MONGODB_URI: z
    .string('is required')
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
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
