import { readFileSync } from 'node:fs';

const bundlePath = new URL('../dist/extension.cjs', import.meta.url);
const text = readFileSync(bundlePath, 'utf8');
const forbidden = [
  'eval(',
  'new Function',
  'child_process',
  "require('http')",
  "require('https')",
  "require('net')",
  'fetch('
];
const hits = forbidden.filter((pattern) => text.includes(pattern));
if (hits.length) {
  console.error(`check-bundle: forbidden patterns found in dist/extension.cjs: ${hits.join(', ')}`);
  process.exit(1);
}
console.log('check-bundle: dist/extension.cjs is clean.');
