import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
// Only the API's own dependencies are external (installed in the image); @asha/shared and its deps are bundled.
const external = Object.keys(pkg.dependencies).filter((d) => d !== '@asha/shared');

await build({
  entryPoints: { server: 'src/server.ts', purgeAudio: 'src/jobs/purgeAudio.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  external,
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
console.log('built dist/server.js, dist/purgeAudio.js');
