import { writeFileSync } from 'node:fs';
import { buildApp } from '../app';
import { loadConfig } from '../config';
import { createDeps } from '../container';

const config = loadConfig({ ...process.env, NODE_ENV: 'test', AUTH_MODE: 'dev', REPO: 'memory' });
const app = await buildApp(await createDeps(config));
await app.ready();
writeFileSync('openapi.json', JSON.stringify(app.swagger(), null, 2));
console.log('wrote openapi.json');
await app.close();
