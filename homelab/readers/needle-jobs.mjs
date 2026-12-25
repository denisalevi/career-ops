// Usage: node local/needle-jobs.mjs <board> [<board> ...]
// Reads needle.so company job boards (jobs.needle.so/<board>) for scan.mjs's
// local_parser and prints jobs-json-v1. The board page is server-rendered: each
// posting is an <a href="/<board>/<uuid>"> holding an <h3>/<h4> title and spans for
// employment type, place (with work mode in brackets) and pay. One request per
// board, public pages only; the company name comes from the page title.
import { get, sleep, print } from './_board-util.mjs';
import { boardOf, parseBoard } from './needle-parse.mjs';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h') || !args.length) {
  console.log('usage: node needle-jobs.mjs <board|https://jobs.needle.so/board> [...]   prints jobs-json-v1');
  process.exit(args.length ? 0 : 2);
}
const jobs = [];
for (const [i, a] of args.entries()) {
  const board = boardOf(a);
  if (!board) { console.error(`needle: not a board: ${a}`); continue; }
  if (i) await sleep(1500);
  try { jobs.push(...parseBoard(await get(`https://jobs.needle.so/${board}`), board)); }
  catch (e) { console.error(`needle ${board}: ${e.message}`); }
}
print(jobs);
