// Usage: node local/bernstein-jobs.mjs [maxItems]
// Reads the Bernstein Network job board (computational neuroscience, Germany)
// through its public WordPress REST API and prints jobs-json-v1 for scan.mjs's
// local_parser. Zero auth, one request. Postings name no employer field, so the
// company is the board itself; the evaluation reads the employer from the JD.
const max = Math.min(Math.max(parseInt(process.argv[2] || '50', 10) || 50, 1), 100);
const url = `https://www.bernstein-network.de/wp-json/wp/v2/stellenangebote?per_page=${max}&_fields=id,date,link,title`;
const res = await fetch(url, { headers: { 'user-agent': 'career-ops local parser' }, signal: AbortSignal.timeout(20000) });
if (!res.ok) { console.error(`bernstein: HTTP ${res.status}`); process.exit(1); }
const body = await res.json();
if (!Array.isArray(body)) { console.error('bernstein: unexpected response'); process.exit(1); }
const decode = (s) => String(s || '')
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
// The board's own posting pages only redirect to the index; the real posting
// is the external "mehr" link on the index page, which is rendered by JS. Read
// those links with browser-extract.mjs (headless Chromium, zero tokens) and
// match them to the API titles. Fall back to the board link if that fails.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const norm = (s) => decode(s).toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
const external = new Map();
try {
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'browser-extract.mjs');
  const out = execFileSync(process.execPath, [script, 'https://bernstein-network.de/karriere/stellenangebote/', '--mode', 'listing', '--max', '200', '--timeout', '30000'], { encoding: 'utf8', timeout: 90000 });
  for (const j of JSON.parse(out).jobs || []) {
    if (j?.url && !/bernstein-network\.de\/(?!wp-content)/.test(j.url)) external.set(norm(j.title).slice(0, 60), j.url);
  }
} catch { /* keep board links */ }
const jobs = body
  .filter((p) => p?.title?.rendered && /^https:\/\/(www\.)?bernstein-network\.de\//.test(p.link || ''))
  .map((p) => ({
    title: decode(p.title.rendered),
    url: external.get(norm(p.title.rendered).slice(0, 60)) || p.link,
    company: 'Bernstein Network job board',
    location: 'Germany',
    postedAt: String(p.date || '').slice(0, 10) || undefined,
  }));
process.stdout.write(JSON.stringify({ jobs }));
