// Last-resort JD readers for career sites whose posting page reads as a landing
// page or an empty shell to fetch-jd.mjs and browser-extract.mjs:
//  - Phenom sites (PwC, EMD, TD SYNNEX, ASN Bank, Quest Global …): a /global/en/job/<id>
//    link redirects to the home page; the country path (/us/en/, /uk/en/, /ce/en/,
//    /nl/nl/) serves the job, with the text in the page's `phApp.ddo` JSON.
//  - Oracle HCM Candidate Experience: the page is a shell; the public REST
//    endpoint recruitingCEJobRequisitionDetails carries the description.
//  - SuccessFactors pages with a candidateui `csb-loader` (Bechtle): the text is
//    rendered inside shadow DOM, so read it with a shadow-piercing walk.
//  - HTTP 410 from the posting URL means the posting is closed.
// Public pages only: no sign-in, no captcha or bot-check workarounds. A page that
// answers with a bot check is a miss.
//
//   node homelab/nightly/jd-fallbacks.mjs <url>
// stdout: JSON { text, title?, url, method } (exit 0) | { closed: true, evidence } (exit 3) | { miss } (exit 1)
import { isMainModule } from '../../lib/is-main-module.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…' };
export const decode = (s) => String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+|#39);/gi, (m, k) => ENT[k.toLowerCase()] ?? m);
export function htmlToText(html) {
  return decode(String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/(?:p|div|h\d|ul|ol|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const words = (s) => (String(s || '').match(/\S+/g) || []).length;

// ---------- Phenom ----------
const PHENOM_JOB = /^(https?:\/\/[^/]+)\/([a-z]{2,8})\/([a-z]{2})\/job\/([^/?#]+)/i;
/** { origin, site, lang, id } of a Phenom-style job URL, or null. */
export function phenomParts(url) {
  const m = String(url || '').match(PHENOM_JOB);
  return m ? { origin: m[1], site: m[2].toLowerCase(), lang: m[3].toLowerCase(), id: m[4] } : null;
}
/** After a redirect away from the job: the same job under the locale the site redirected to. */
export function phenomRetryUrl(url, finalUrl) {
  const p = phenomParts(url);
  if (!p) return null;
  const f = String(finalUrl || '').match(/^(https?:\/\/[^/]+)\/([a-z]{2,8})\/([a-z]{2})(?:[/?#]|$)/i);
  if (!f || f[1].toLowerCase() !== p.origin.toLowerCase()) return null;
  if (f[2].toLowerCase() === p.site && f[3].toLowerCase() === p.lang) return null;
  return `${p.origin}/${f[2].toLowerCase()}/${f[3].toLowerCase()}/job/${p.id}`;
}
/** The object literal assigned to `phApp.ddo` in a Phenom page, parsed, or null. */
export function phenomDdo(html) {
  const s = String(html || '');
  const at = s.search(/phApp\.ddo\s*=\s*\{/);
  if (at < 0) return null;
  const start = s.indexOf('{', at);
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { end = i + 1; break; }
  }
  if (end < 0) return null;
  try { return JSON.parse(s.slice(start, end)); } catch { return null; }
}
/** JD text from a Phenom page's ddo, or null when the page holds no job (home page). */
export function phenomJob(html) {
  const job = phenomDdo(html)?.jobDetail?.data?.job;
  if (!job?.title) return null;
  const place = job.location || job.cityStateCountry || [job.city, job.state, job.country].filter(Boolean).join(', ');
  const body = [job.description, job.qualifications, job.responsibilities].filter(Boolean).map(htmlToText).join('\n\n');
  if (!body) return null;
  const head = [job.title, place, job.type, job.postedDate ? `Posted: ${String(job.postedDate).slice(0, 10)}` : ''].filter(Boolean).join('\n');
  return { title: job.title, location: place, text: `${head}\n\n${body}` };
}

// ---------- Oracle HCM ----------
const ORACLE_JOB = /^(https?:\/\/[^/]+)\/hcmUI\/CandidateExperience\/[a-z-]+\/sites\/([^/]+)\/job\/(\d+)/i;
/** REST URL for an Oracle Candidate Experience job page, or null. */
export function oracleRestUrl(url) {
  const m = String(url || '').match(ORACLE_JOB);
  if (!m) return null;
  const site = /^CX(_\d+)?$/i.test(m[2]) ? m[2].toUpperCase() : 'CX_1';
  return `${m[1]}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${m[3]}%22,siteNumber=${site}`;
}
/** JD text from the REST answer, or null. */
export function oracleJob(json) {
  const it = json?.items?.[0];
  if (!it?.Title) return null;
  const body = [it.ExternalDescriptionStr, it.ExternalResponsibilitiesStr, it.ExternalQualificationsStr, it.CorporateDescriptionStr].filter(Boolean).map(htmlToText).join('\n\n');
  if (!body) return null;
  const place = [it.PrimaryLocation, ...(it.secondaryLocations || []).map((l) => l?.Name).filter(Boolean)].filter(Boolean).join(' / ');
  return { title: it.Title, location: place, text: `${it.Title}\n${place}\n\n${body}` };
}

// ---------- SuccessFactors + candidateui (shadow DOM) ----------
export const isCsbShell = (html) => /<csb-loader\b/i.test(String(html || ''));
async function shadowText(url) {
  const { chromium } = await import('playwright');
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ userAgent: UA });
    await p.goto(url, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => {});
    await p.waitForTimeout(3000);
    return await p.evaluate(() => {
      const BLOCK = /^(P|DIV|LI|H\d|BR|UL|OL|SECTION|TR)$/;
      const walk = (n) => {
        let s = '';
        if (n.shadowRoot) s += walk(n.shadowRoot);
        for (const c of n.childNodes) {
          if (c.nodeType === 3) s += c.textContent;
          else if (c.nodeType === 1 || c.nodeType === 11) {
            if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(c.tagName || '')) continue;
            s += walk(c);
            if (BLOCK.test(c.tagName || '')) s += '\n';
          }
        }
        return s;
      };
      const r = document.querySelector('[aria-labelledby=jobDescRegion]') || document.querySelector('csb-loader')?.parentElement;
      return r ? walk(r) : '';
    });
  } finally { await b.close(); }
}

// ---------- dispatch ----------
const BOT_CHECK = /<title>\s*Just a moment\.\.\.\s*<\/title>|challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform|cf-chl-/i;
export async function readFallback(url, { fetchImpl = fetch, browser = shadowText } = {}) {
  const get = (u) => fetchImpl(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json' }, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
  const oracle = oracleRestUrl(url);
  if (oracle) {
    const r = await get(oracle).catch(() => null);
    if (r?.ok) { const j = oracleJob(await r.json().catch(() => null)); if (j && words(j.text) >= 150) return { ...j, url, method: 'oracle-rest' }; }
    return { miss: 'oracle REST had no description' };
  }
  const r = await get(url).catch(() => null);
  if (!r) return { miss: 'fetch failed' };
  if (r.status === 410) return { closed: true, evidence: `HTTP 410 Gone from ${url}` };
  const html = await r.text().catch(() => '');
  if (BOT_CHECK.test(html)) return { miss: 'bot check' };
  if (phenomParts(url)) {
    let j = phenomJob(html), at = r.url;
    const retry = j ? null : phenomRetryUrl(url, r.url);
    if (retry) {
      const r2 = await get(retry).catch(() => null);
      if (r2?.status === 410) return { closed: true, evidence: `HTTP 410 Gone from ${retry}` };
      if (r2?.ok) { j = phenomJob(await r2.text()); at = r2.url; }
    }
    if (j && words(j.text) >= 150) return { ...j, url: at, method: retry ? 'phenom-country-path' : 'phenom-ddo' };
  }
  if (isCsbShell(html) && browser) {
    const t = (await browser(url).catch(() => '')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
    if (words(t) >= 150) return { text: t, url, method: 'shadow-dom' };
  }
  return { miss: 'no fallback matched' };
}

if (isMainModule(import.meta.url)) {
  const url = process.argv[2];
  if (url === '--help' || url === '-h') { console.log('usage: node jd-fallbacks.mjs <url>   JSON {text}|{closed}|{miss}'); process.exit(0); }
  if (!url) { console.error('usage: node jd-fallbacks.mjs <url>'); process.exit(2); }
  const out = await readFallback(url);
  process.stdout.write(JSON.stringify(out));
  process.exit(out.text ? 0 : out.closed ? 3 : 1);
}
