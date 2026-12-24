// Shared bits for the homelab board readers (local_parser, jobs-json-v1).
// Polite by design: one pass per run, an honest user agent, a pause between
// requests, public pages and feeds only; no logins, no bot-wall workarounds.
export const UA = 'career-ops job reader (personal job search; https://github.com/career-ops-hq/career-ops)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function get(url, { accept = 'text/html,application/xml;q=0.9,*/*;q=0.8', timeout = 25000 } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.text();
}
export const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
export const tag = (xml, name) => { const m = String(xml).match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? decode(m[1]) : ''; };
/** Search terms from argv (each arg one term), else the defaults. */
export const terms = (defaults) => (process.argv.slice(2).filter((a) => !/^--/.test(a)).length ? process.argv.slice(2).filter((a) => !/^--/.test(a)) : defaults);
export function print(jobs) {
  const seen = new Set();
  const out = jobs.filter((j) => j.url && j.title && !seen.has(j.url) && seen.add(j.url));
  process.stdout.write(JSON.stringify({ jobs: out }) + '\n');
}
