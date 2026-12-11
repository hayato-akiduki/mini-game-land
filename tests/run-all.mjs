// Runs every test file in this folder in its own process and reports failures together.
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const skip = new Set(['run-all.mjs', 'client-html.cjs']);
const files = readdirSync(dir).filter(f => /\.(c|m)js$/.test(f) && !skip.has(f)).sort();
const failed = [];
for (const file of files) {
  const result = spawnSync(process.execPath, [path.join(dir, file)], {encoding: 'utf8'});
  if (result.status === 0) console.log('ok   ' + file);
  else { failed.push(file); console.log('FAIL ' + file + '\n' + (result.stderr || result.stdout).trim().split('\n').slice(0, 12).join('\n')); }
}
console.log(`\n${files.length - failed.length}/${files.length} test files passed`);
process.exit(failed.length ? 1 : 0);
