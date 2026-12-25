// Prints how many Map keyword searches (over the block configs A, B, C, ...) are read to their end.
// Exit 0 when all are done, 1 otherwise.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import * as yaml from 'js-yaml';
import { loadYaml } from '../../lib/yaml-document.mjs';
import { buildIndexSearches, indexSearchKey, keywordToQuery } from '../../lib/career-ops-index.mjs';
const root = process.argv[2];
const variants = (process.argv[3] || readdirSync(`${root}/data`).map((f) => f.match(/^portals-map-([A-Z])\.yml$/)?.[1]).filter(Boolean).sort().join('')).split('');
const focusOut = process.argv[4]; // optional: write a Map-only config sending only the keywords not yet read to their end
// One block: read its own bookmarks (data/map-state/<V>.json); all blocks: the live state file.
const stFile = variants.length === 1 && existsSync(`${root}/data/map-state/${variants[0]}.json`)
  ? `${root}/data/map-state/${variants[0]}.json` : `${root}/data/.career-ops-index.json`;
const st = JSON.parse(readFileSync(stFile, 'utf8')).searches || {};
const qs = new Map(), kwOf = new Map();
for (const v of variants) {
  const d = loadYaml(readFileSync(`${root}/data/portals-map-${v}.yml`, 'utf8'));
  const byQ = new Map(); for (const kw of d.title_filter.positive) { const q = keywordToQuery(kw); if (q && !byQ.has(q.toLowerCase())) byQ.set(q.toLowerCase(), kw); }
  for (const s of buildIndexSearches(d, { firstSeenSince: 'x' }).searches) { qs.set(indexSearchKey(s), s.query); kwOf.set(indexSearchKey(s), byQ.get(s.query.toLowerCase())); }
}
// A block's config may continue with earlier keywords; those are finished in their own pass.
if (variants.length === 1 && variants[0] !== 'A') {
  const a = loadYaml(readFileSync(`${root}/data/portals-map-A.yml`, 'utf8'));
  for (const s of buildIndexSearches(a, { firstSeenSince: 'x' }).searches) qs.delete(indexSearchKey(s));
}
const notRun = [], open = [], openKw = [];
for (const [k, q] of qs) { const e = st[k]; if (!e || e.cursor) { (e ? open : notRun).push(q); openKw.push(kwOf.get(k)); } }
if (focusOut && variants.length === 1) {
  const d = loadYaml(readFileSync(`${root}/data/portals-map-${variants[0]}.yml`, 'utf8'));
  d.title_filter.positive = openKw;
  writeFileSync(focusOut, `# GENERATED focus config (block ${variants[0]}, keywords still paging). Do not edit.\n` + yaml.dump(d, { lineWidth: 200 }));
}
console.log(`[${variants.join('')}] keywords ${qs.size}: done ${qs.size - notRun.length - open.length}, still paging ${open.length} [${open.join(', ')}], never run ${notRun.length}`);
process.exit(notRun.length + open.length === 0 ? 0 : 1);
