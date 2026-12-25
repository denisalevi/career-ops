// What the tracker already holds, for the nightly runners: rows by report number, by
// posting URL (from each report's **URL:** line; the tracker has no URL column) and by
// company + role. Also the per-URL count of evaluation tries that produced nothing.
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export const normKey = (company, role) => `${company} | ${role}`.normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9|]+/g, ' ').replace(/\s+/g, ' ').trim();
export const normUrl = (u) => String(u || '').trim().replace(/^http:/, 'https:').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/** @returns {{ byReport: Map, byUrl: Map, byKey: Map }} values { n, company, role, status } */
export function trackerIndex(root) {
  const byReport = new Map(), byUrl = new Map(), byKey = new Map();
  const apps = join(root, 'data/applications.md');
  if (!existsSync(apps)) return { byReport, byUrl, byKey };
  for (const l of readFileSync(apps, 'utf8').split('\n')) {
    const c = l.split('|').map((s) => s.trim());
    if (c.length < 10 || !/^\d+$/.test(c[1])) continue;
    const row = { n: c[1].replace(/^0+/, '') || '0', company: c[3], role: c[4], status: c[6] };
    const rep = l.match(/\]\((?:\.\.\/)?reports\/(\d+)-/);
    if (rep) byReport.set(rep[1].replace(/^0+/, ''), row);
    if (!byKey.has(normKey(row.company, row.role))) byKey.set(normKey(row.company, row.role), row);
  }
  const dir = join(root, 'reports');
  if (existsSync(dir)) for (const f of readdirSync(dir)) {
    const m = f.match(/^(\d+)-.*\.md$/); if (!m) continue;
    const row = byReport.get(m[1].replace(/^0+/, '')); if (!row) continue;
    const head = readFileSync(join(dir, f), 'utf8').slice(0, 3000);
    const u = head.match(/^\*\*URL:\*\*\s*<?(\S+?)>?\s*$/m);
    if (u) byUrl.set(normUrl(u[1]), row);
  }
  return { byReport, byUrl, byKey };
}

/** The tracker row a pending role already has (same posting URL, or same company + role). */
export function inTracker(idx, p) {
  return idx.byUrl.get(normUrl(p.url)) || idx.byKey.get(normKey(p.company, p.role)) || null;
}

/** Tries that produced no tracker addition, per posting URL (data/nightly/eval-tries.json). */
export function triesStore(root) {
  const f = join(root, 'data/nightly/eval-tries.json');
  let t = {}; try { t = JSON.parse(readFileSync(f, 'utf8')); } catch {}
  return {
    bump: (url) => (t[normUrl(url)] = (t[normUrl(url)] || 0) + 1),
    clear: (url) => { delete t[normUrl(url)]; },
    save: () => { writeFileSync(f + '.tmp', JSON.stringify(t, null, 1)); renameSync(f + '.tmp', f); },
  };
}
