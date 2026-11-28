import { buildApp } from './app';
import { loadConfig } from './config';
import { createDeps } from './container';

const config = loadConfig();
const app = await buildApp(await createDeps(config, process.env.PUBLIC_BASE_URL || undefined));

let closing = false;
const close = async (signal: string) => {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'shutting_down');
  const forceExit = setTimeout(() => {
    app.log.error('forced_shutdown_timeout');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    app.log.error(err, 'shutdown_error');
    process.exit(1);
  }
};

process.on('SIGTERM', () => void close('SIGTERM'));
process.on('SIGINT', () => void close('SIGINT'));
process.on('unhandledRejection', (err) => {
  app.log.error(err, 'unhandled_rejection');
});

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (err) {
  app.log.fatal(err, 'startup_failed');
  process.exit(1);
}
