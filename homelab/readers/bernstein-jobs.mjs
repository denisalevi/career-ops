// Usage: node local/bernstein-jobs.mjs [maxItems]
// Reads the Bernstein Network job board (computational neuroscience, Germany)
// through its public WordPress REST API and prints jobs-json-v1 for scan.mjs's
// local_parser. Zero auth, two requests (API + index page). The index page gives
// each entry's real posting link, city and institution; an entry missing there
// keeps the board link and the board as company.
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
// The board's own posting pages only redirect to the index; the real posting is
// the external link of the entry on the index page. The index is server-rendered:
// each entry is <h4><a href=REAL>title</a></h4> with "Stadt:" and "Institution:"
// lines, so read those links, places and employers from the plain HTML (no browser).
// Fall back to the board link when an entry is not found.
const norm = (s) => decode(s).toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
export function parseIndex(html) {
  const out = new Map();
  const blocks = String(html || '').split(/<div class="col-md-6 stelle-uebersicht/).slice(1);
  for (const b of blocks) {
    const a = b.match(/<h4>\s*<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const city = decode((b.match(/<strong>Stadt:<\/strong>([\s\S]*?)<\/div>/i) || [])[1]);
    const inst = decode((b.match(/<strong>Institution:<\/strong>([\s\S]*?)<\/div>/i) || [])[1]);
    const key = norm(a[2]).slice(0, 60);
    if (!out.has(key)) out.set(key, { url: decode(a[1]), city, inst });
  }
  return out;
}
let index = new Map();
try {
  const r = await fetch('https://bernstein-network.de/karriere/stellenangebote/', { headers: { 'user-agent': 'career-ops local parser' }, signal: AbortSignal.timeout(20000) });
  if (r.ok) index = parseIndex(await r.text());
} catch { /* keep board links */ }
const jobs = body
  .filter((p) => p?.title?.rendered && /^https:\/\/(www\.)?bernstein-network\.de\//.test(p.link || ''))
  .map((p) => ({
    title: decode(p.title.rendered),
    url: index.get(norm(p.title.rendered).slice(0, 60))?.url || p.link,
    company: index.get(norm(p.title.rendered).slice(0, 60))?.inst || 'Bernstein Network job board',
    location: index.get(norm(p.title.rendered).slice(0, 60))?.city || 'Germany',
    postedAt: String(p.date || '').slice(0, 10) || undefined,
  }));
process.stdout.write(JSON.stringify({ jobs }));
