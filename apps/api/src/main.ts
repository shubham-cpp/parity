import { createApp } from './app.js';
import { loadEnv } from './env.js';

async function bootstrap() {
  const env = loadEnv(process.env);
  const app = await createApp(env);
  app.enableShutdownHooks();
  await app.listen(env.PORT);
}

await bootstrap();
