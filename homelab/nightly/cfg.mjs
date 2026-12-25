// Per-install settings for the nightly kit: local/nightly/nightly.config.json
// (falls back to nightly.config.example.json). Nothing personal lives in the scripts.
import { readFileSync, existsSync } from 'node:fs';
import { isMainModule } from '../../lib/is-main-module.mjs';
const dir = new URL('./', import.meta.url).pathname;
const file = existsSync(dir + 'nightly.config.json') ? dir + 'nightly.config.json' : dir + 'nightly.config.example.json';
export const CFG = JSON.parse(readFileSync(file, 'utf8'));
// `node cfg.mjs key` prints one value (for the shell scripts).
if (isMainModule(import.meta.url) && ['--help', '-h'].includes(process.argv[2])) console.log('usage: node cfg.mjs <key>   prints one value of nightly.config.json');
else if (isMainModule(import.meta.url) && process.argv[2]) console.log(CFG[process.argv[2]] ?? '');
