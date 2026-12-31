// What the tracker already holds, for the nightly runners: rows by report number, by
// posting URL (from each report's **URL:** line; the tracker has no URL column) and by
// company + role. Also the per-URL count of evaluation tries that produced nothing.
import { renameSyncWithRetry } from '../../lib/rename-retry.mjs';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const normKey = (company, role) => `${company} | ${role}`.normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9|]+/g, ' ').replace(/\s+/g, ' ').trim();
export const normUrl = (u) => String(u || '').trim().replace(/^http:/, 'https:').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/** @returns {{ byReport: Map, byUrl: Map, byKey: Map }} values { n, company, role, status } */
export function trackerIndex(root) {
  const byReport = new Map(), byUrl = new Map(), byKey = new Map(), byTitle = new Map(), byKeyAll = new Map();
  const apps = join(root, 'data/applications.md');
  if (!existsSync(apps)) return { byReport, byUrl, byKey, byTitle, byKeyAll };
  for (const l of readFileSync(apps, 'utf8').split('\n')) {
    const c = l.split('|').map((s) => s.trim());
    if (c.length < 10 || !/^\d+$/.test(c[1])) continue;
    const row = { n: c[1].replace(/^0+/, '') || '0', company: c[3], role: c[4], status: c[6] };
    const rep = l.match(/\]\((?:\.\.\/)?reports\/(\d+)-/);
    if (rep) byReport.set(rep[1].replace(/^0+/, ''), row);
    const k = normKey(row.company, row.role);
    if (!byKey.has(k)) byKey.set(k, row);
    if (!byKeyAll.has(k)) byKeyAll.set(k, []); byKeyAll.get(k).push(row);
  }
  const dir = join(root, 'reports');
  if (existsSync(dir)) for (const f of readdirSync(dir)) {
    const m = f.match(/^(\d+)-.*\.md$/); if (!m) continue;
    const row = byReport.get(m[1].replace(/^0+/, '')); if (!row) continue;
    const head = readFileSync(join(dir, f), 'utf8').slice(0, 3000);
    const u = head.match(/^\*\*URL:\*\*\s*<?(\S+?)>?\s*$/m);
    if (u) { row.url = u[1]; byUrl.set(normUrl(u[1]), row); byUrl.set(canonUrl(u[1]), row); }
    const pl = head.match(/^\*\*(?:Place|Location):\*\*\s*(.+)$/m); if (pl) row.location = pl[1].trim();
  }
  for (const row of byReport.values()) { const t = titleKey(row.role); if (!t) continue; if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(row); }
  return { byReport, byUrl, byKey, byTitle, byKeyAll };
}

/**
 * The tracker row a pending role already has: same posting URL, or same company + role in
 * a place that does not conflict. The same title in another city or country is another
 * role (Anthropic's FDE in Munich is not its FDE in London) and is evaluated on its own.
 */
export function inTracker(idx, p) {
  const k = normKey(p.company, p.role);
  const sameKey = idx.byKeyAll
    ? (idx.byKeyAll.get(k) || []).find((r) => placeMatch(r.location, p.location) !== 'different')
    : idx.byKey.get(k);
  return idx.byUrl.get(normUrl(p.url)) || idx.byUrl.get(canonUrl(p.url)) || sameKey
    || (idx.byTitle?.get(titleKey(p.role)) || []).find((r) => samePosting(r, p)) || null;
}

// ---- the same posting reached through two sources ----
const fold = (x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase();
/** The posting URL without language variants: index.php.de/.en, /en/ or /de/ path parts, umantis Description/N, jobNNNNe. */
export function canonUrl(u) {
  return normUrl(u).replace(/(\.php|\.html?)\.(?:de|en|fr|nl|no|sv|da|fi|it|es)$/, '$1')
    .replace(/\/(?:en|de|fr|nl|no|sv|da|fi|it|es|en-gb|en-us|de-de)(?=\/)/g, '')
    .replace(/(\/vacancies\/\d+\/description)\/\d+$/, '$1')
    .replace(/(\/job\d+)e$/, '$1'); // hzdr.de/job2347e is the English page of job2347
}
/** The job title without gender tags, reference numbers and punctuation. */
export function titleKey(t) {
  return fold(t).replace(/\((?:[a-z*]{1,3}\s*[\/|,*:]\s*){1,4}[a-z*]{1,3}\)|\b(?:[mwfdx]\s*\/\s*){2,3}[mwfdx]\b|\(all genders?\)|\ball genders?\b/g, ' ')
    .replace(/\b(?:ref(?:erence)?\.?\s*(?:nr|no|number)?\.?|kennziffer|job id)\s*[:#]?\s*[\w.\/-]*\d[\w.\/-]*/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const GENERIC = new Set('helmholtz zentrum zentrums centre center for fur und and of the der die das fuer research forschung forschungszentrum institute institut gmbh ev e v ag se association gemeinschaft german deutsches deutsche national lab laboratory university universitat network netzwerk group gruppe holding company corporation co as asa ab aps oy bv nv sa spa srl'.split(' '));
const employerWords = (c) => new Set(fold(c).replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !GENERIC.has(w)));
const NOT_ACRONYM = new Set(['gmbh', 'ltd', 'inc', 'llc', 'plc', 'ggmbh', 'kgaa', 'usa', 'eur']);
const acronyms = (c) => new Set([...String(c || '').matchAll(/\(([A-Z][A-Za-z]{2,7})\)|\b([A-Z]{3,6})\b/g)].map((m) => (m[1] || m[2]).toLowerCase()).filter((x) => !NOT_ACRONYM.has(x)));
/** Two names for one employer: a shared acronym (UFZ), or one name's own words inside the other's. */
export function sameEmployer(a, b) {
  const xa = acronyms(a), xb = acronyms(b);
  for (const x of xa) if (xb.has(x) || employerWords(b).has(x)) return true;
  for (const x of xb) if (employerWords(a).has(x)) return true;
  const wa = employerWords(a), wb = employerWords(b);
  if (!wa.size || !wb.size) return false;
  const [s, l] = wa.size <= wb.size ? [wa, wb] : [wb, wa];
  return [...s].every((w) => l.has(w));
}
const placeWords = (p) => new Set(fold(p).split(/[^a-z]+/).filter((w) => w.length > 2 && !/^(?:germany|deutschland|remote|hybrid|near|bei|and|the|onsite|europe|city)$/.test(w)));
/** 'same' (a shared town), 'different' (both known, no town in common) or 'unknown'. */
export function placeMatch(a, b) {
  const pa = placeWords(a), pb = placeWords(b);
  if (!pa.size || !pb.size) return 'unknown';
  return [...pa].some((w) => pb.has(w)) ? 'same' : 'different';
}
/**
 * One posting under two listings: the same canonical URL, or the same title with no
 * conflicting place and either the same employer (under another name) or, for a specific
 * title, the same town.
 * Distinct roles at one employer differ in title, or in place, and stay apart.
 */
export function samePosting(a, b) {
  if (a.url && b.url && canonUrl(a.url) === canonUrl(b.url)) return true;
  const ta = titleKey(a.role), tb = titleKey(b.role);
  if (!ta || ta !== tb) return false;
  const pm = placeMatch(a.location, b.location);
  if (pm === 'different') return false;
  // Another employer name in the same town only for a specific title (5+ words): a plain
  // "Postdoctoral Researcher" in one city is often two different jobs.
  return sameEmployer(a.company, b.company) || (pm === 'same' && ta.split(' ').length >= 5);
}
/** Pending roles that repeat an earlier one in the list: Map(id of the repeat -> the role it repeats). */
export function repeatsWithin(list) {
  const out = new Map(), kept = [];
  for (const p of list) { const first = kept.find((k) => samePosting(k, p)); if (first) out.set(p.id, first); else kept.push(p); }
  return out;
}

/** Tries that produced no tracker addition, per posting URL (data/nightly/eval-tries.json). */
export function triesStore(root) {
  const f = join(root, 'data/nightly/eval-tries.json');
  let t = {}; try { t = JSON.parse(readFileSync(f, 'utf8')); } catch {}
  return {
    bump: (url) => (t[normUrl(url)] = (t[normUrl(url)] || 0) + 1),
    clear: (url) => { delete t[normUrl(url)]; },
    save: () => { writeFileSync(f + '.tmp', JSON.stringify(t, null, 1)); renameSyncWithRetry(f + '.tmp', f); },
  };
}
