// EURAXESS (EU research jobs): the public job search page per search term, read with
// career-ops' own headless browser (browser-extract.mjs, listing mode), jobs-json-v1.
// One page per term, a pause between terms.
// Usage: node local/euraxess-jobs.mjs ["term" ...]
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { sleep, terms, print } from './_board-util.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const script = [join(here, '..', 'browser-extract.mjs'), join(here, '..', '..', 'browser-extract.mjs')].find(existsSync);
const jobs = [];
for (const t of terms(['machine learning'])) {
  try {
    const out = execFileSync(process.execPath, [script, `https://euraxess.ec.europa.eu/jobs/search?keywords=${encodeURIComponent(t)}`, '--mode', 'listing', '--max', '300', '--timeout', '60000'], { encoding: 'utf8', timeout: 120000 });
    for (const l of JSON.parse(out).jobs || []) if (/^https:\/\/euraxess\.ec\.europa\.eu\/jobs\/\d+$/.test(l.url)) jobs.push({ title: l.title, url: l.url, company: 'EURAXESS', location: '' });
  } catch (e) { console.error(`euraxess: ${t}: ${String(e.message).slice(0, 120)}`); }
  await sleep(3000);
}
print(jobs);
