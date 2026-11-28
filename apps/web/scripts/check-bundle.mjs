import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
// Budget from the spec: total JS < 250 KB gzipped.
const dir = new URL('../dist/assets/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
let total = 0;
for (const f of files) {
  const gz = gzipSync(readFileSync(new URL(f, dir))).length;
  total += gz;
  console.log(`${f.padEnd(40)} ${(gz / 1024).toFixed(1)} KB gz`);
}
console.log(`total JS ${(total / 1024).toFixed(1)} KB gz (budget 250 KB)`);
if (total > 250 * 1024) {
  console.error('JS bundle over budget');
  process.exit(1);
}
