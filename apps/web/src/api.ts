import { healthSchema, type Health } from '@parity/contracts';

/** Resolves for both healthy (200) and unavailable (503); rejects when the API gives no valid reply. */
export async function getHealth({ signal }: { signal: AbortSignal }): Promise<Health> {
  const response = await fetch('/api/v1/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  return healthSchema.parse(await response.json());
}
