// Per-install settings for the nightly kit: local/nightly/nightly.config.json
// (falls back to nightly.config.example.json). Nothing personal lives in the scripts.
import { readFileSync, existsSync } from 'node:fs';
const dir = new URL('./', import.meta.url).pathname;
const file = existsSync(dir + 'nightly.config.json') ? dir + 'nightly.config.json' : dir + 'nightly.config.example.json';
export const CFG = JSON.parse(readFileSync(file, 'utf8'));
// `node cfg.mjs key` prints one value (for the shell scripts).
if (process.argv[1] && process.argv[1].endsWith('cfg.mjs') && process.argv[2]) console.log(CFG[process.argv[2]] ?? '');
