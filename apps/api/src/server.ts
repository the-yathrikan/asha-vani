import { buildApp } from './app';
import { loadConfig } from './config';
import { createDeps } from './container';

const config = loadConfig();
const app = await buildApp(await createDeps(config, process.env.PUBLIC_BASE_URL));
const close = async () => {
  await app.close();
  process.exit(0);
};
process.on('SIGTERM', close);
process.on('SIGINT', close);
await app.listen({ port: config.PORT, host: config.HOST });
