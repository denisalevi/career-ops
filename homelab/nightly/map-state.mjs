// Per-block career-ops Map bookmarks. The Map state file (data/.career-ops-index.json)
// keeps cursors only for the searches of the latest scan, so each keyword block keeps
// its own copy in data/map-state/<V>.json and swaps it in before its scans.
// A focus scan sends only the keywords still paging, so its live state holds just those:
// 'merge' folds the live searches into the block's file instead of replacing it.
// Usage: node map-state.mjs <root> save|merge|load <V>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const [root, op, v] = process.argv.slice(2);
const live = `${root}/data/.career-ops-index.json`, blk = `${root}/data/map-state/${v}.json`;
const cur = JSON.parse(readFileSync(live, 'utf8'));
if (op === 'save') writeFileSync(blk, JSON.stringify({ searches: cur.searches || {} }, null, 2) + '\n');
else if (op === 'merge') {
  const old = existsSync(blk) ? JSON.parse(readFileSync(blk, 'utf8')).searches || {} : {};
  writeFileSync(blk, JSON.stringify({ searches: { ...old, ...(cur.searches || {}) } }, null, 2) + '\n');
} else if (op === 'load') {
  const searches = existsSync(blk) ? JSON.parse(readFileSync(blk, 'utf8')).searches || {} : {};
  writeFileSync(live, JSON.stringify({ ...cur, searches }, null, 2) + '\n');
} else { console.error('usage: map-state.mjs <root> save|merge|load <V>'); process.exit(2); }
