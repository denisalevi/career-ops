#!/usr/bin/env node
// Per-keyword audit over data/scan-history.tsv (zero-LLM, read-only).
// For each title_filter.positive keyword: hits, unique (no other keyword matches),
// and unique split by this install's location_filter: workable / not workable / no location.
// Usage: node local/nightly/keyword-audit.mjs [--json] [--since YYYY-MM-DD]
import fs from 'fs';
import { loadYaml } from '../../lib/yaml-document.mjs';
import { matchedTitleKeywords, buildLocationFilter } from '../../scan.mjs';
const root = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2);
const since = args.includes('--since') ? args[args.indexOf('--since') + 1] : null;
const portals = loadYaml(fs.readFileSync(root + 'portals.yml', 'utf8'));
const tf = portals.title_filter; const kws = tf.positive;
const locOk = buildLocationFilter(portals.location_filter);
const lines = fs.readFileSync(root + 'data/scan-history.tsv', 'utf8').split('\n');
const h = lines[0].split('\t'); const ix = n => h.indexOf(n);
const seen = new Set(); const stats = Object.fromEntries(kws.map(k => [k, { keyword: k, order: kws.indexOf(k) + 1, hits: 0, unique: 0, uEU: 0, uOut: 0, uNA: 0, mapHits: 0, samples: [] }]));
let offers = 0;
for (const l of lines.slice(1)) {
  if (!l) continue; const c = l.split('\t');
  if (since && c[ix('first_seen')] < since) continue;
  if (c[ix('status')] === 'skipped_title') continue;
  const url = c[ix('url')]; if (seen.has(url)) continue; seen.add(url); offers++;
  const title = c[ix('title')]; const loc = (c[ix('location')] || '').trim();
  const m = matchedTitleKeywords(title, tf); const isMap = /index/.test(c[ix('portal')]);
  for (const k of m) { const s = stats[k]; s.hits++; if (isMap) s.mapHits++; if (s.samples.length < 6) s.samples.push(title); }
  if (m.length === 1) { const s = stats[m[0]]; s.unique++;
    if (!loc) s.uNA++; else if (locOk(loc, url, title)) s.uEU++; else s.uOut++; }
}
const rows = Object.values(stats);
for (const r of rows) r.verdict = r.hits === 0 ? 'can go: matches nothing' : r.unique === 0 ? 'can go: nothing unique' : '';
if (args.includes('--json')) { console.log(JSON.stringify({ offers, since, rows }, null, 1)); process.exit(0); }
console.log(`offers ${offers}${since ? ' since ' + since : ''}`);
console.log('#\tkeyword\thits\tmapHits\tunique\tuniqueWorkable\tuniqueOutside\tuniqueNoLoc\tverdict');
for (const r of rows) console.log([r.order, r.keyword, r.hits, r.mapHits, r.unique, r.uEU, r.uOut, r.uNA, r.verdict].join('\t'));
