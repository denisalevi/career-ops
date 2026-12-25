// Pure parsing for needle.so company job boards (see needle-jobs.mjs). No network.
import { decode } from './_board-util.mjs';

export const BOARD_RE = /^[a-z0-9][a-z0-9-]{0,62}$/i;

/** The board slug of a jobs.needle.so URL or a bare slug, or null. */
export function boardOf(arg) {
  const s = String(arg || '').trim();
  const m = s.match(/^https?:\/\/jobs\.needle\.so\/([^/?#]+)/i);
  const slug = m ? m[1] : s;
  return BOARD_RE.test(slug) ? slug.toLowerCase() : null;
}

/** Postings on one board page: [{ title, url, company, location, workMode?, employmentType?, salary? }]. */
export function parseBoard(html, board) {
  const h = String(html || '');
  const company = decode((h.match(/<title>\s*Careers at ([^<]+?)\s*<\/title>/i) || [])[1]) || board;
  const out = [];
  const re = new RegExp(`<a\\b[^>]*href="/${board}/([0-9a-f-]{36})"[^>]*>([\\s\\S]*?)</a>`, 'gi');
  let m;
  while ((m = re.exec(h))) {
    const inner = m[2];
    const title = decode((inner.match(/<h[2-5]\b[^>]*>([\s\S]*?)<\/h[2-5]>/i) || [])[1]);
    if (!title) continue;
    // Each fact is the text of one <span> group after the title (icons are SVG, dropped by decode).
    const facts = [...inner.matchAll(/<span class="flex items-center[^"]*"[^>]*>([\s\S]*?)<\/span>(?=<span class="flex|<\/div>)/gi)].map((x) => decode(x[1])).filter(Boolean);
    const placeRaw = facts.find((f) => /,|\((?:on-?site|remote|hybrid)\)/i.test(f) && !/€|\$|£|\bk\b/.test(f)) || '';
    const MODE = /(?:\s*\(|,\s*)(on-?site|remote|hybrid)\)?\s*$/i;
    const mode = (placeRaw.match(MODE) || [])[1];
    const job = {
      title,
      url: `https://jobs.needle.so/${board}/${m[1]}`,
      company,
      location: placeRaw.replace(MODE, '') || undefined,
    };
    if (mode) job.workMode = /remote/i.test(mode) ? 'remote' : /hybrid/i.test(mode) ? 'hybrid' : 'onsite';
    const type = facts.find((f) => /full-?time|part-?time|intern|working student|contract|freelance/i.test(f) && f !== placeRaw);
    if (type) job.employmentType = type;
    const pay = facts.find((f) => /€|\$|£/.test(f));
    if (pay) job.salary = pay;
    out.push(job);
  }
  return out;
}
