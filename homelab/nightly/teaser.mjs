// Teaser pages: job boards that show only a short teaser of a posting unless the
// reader has an account (Conservation Careers is the first). The runner never
// signs in or accepts terms. A teaser is not dropped as "JD unreadable": the
// worker is told to find the employer's own posting first and evaluate from that.
// Pure functions, no network, so `node --test` covers them.

/** Boards known to show teasers to visitors without an account. */
export const TEASER_BOARDS = [
  { id: 'conservation-careers', label: 'Conservation Careers', host: /(^|\.)conservation-careers\.com$/i },
];

/** Text a membership gate puts where the posting would be. */
export const GATE_TEXT = /\b(?:become a (?:premium )?member|members? only|premium members?|for (?:premium )?members|join (?:us |now |today )?(?:as a member|to (?:view|read|see|unlock))|sign ?up (?:to|for (?:free )?to) (?:view|read|see|unlock|access)|log ?in (?:to|or (?:sign|register) (?:up )?to) (?:view|read|see|access)|(?:register|create (?:a |an )?(?:free )?account) to (?:view|read|see|access|unlock)|unlock (?:this|the full|full)|to (?:view|read|see) (?:the )?(?:full|complete|whole) (?:job|ad|advert|posting|description|details))\b/i;

const MIN_WORDS = 150;
const words = (s) => (String(s || '').match(/\S+/g) || []).length;

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

/** The teaser board a URL belongs to, or null. */
export function teaserBoard(url) {
  const host = hostOf(url);
  return TEASER_BOARDS.find((b) => b.host.test(host)) || null;
}

/**
 * Is this fetched text a teaser? Only for a known teaser board: a short text, or
 * one that carries membership-gate wording. A full ad on the same board is not.
 * @returns {{ teaser: boolean, board?: string, reason?: string }}
 */
export function teaserInfo(url, text) {
  const b = teaserBoard(url);
  if (!b) return { teaser: false };
  const t = String(text || '');
  if (GATE_TEXT.test(t)) return { teaser: true, board: b.label, reason: 'membership gate text' };
  if (words(t) < MIN_WORDS) return { teaser: true, board: b.label, reason: `only ${words(t)} words` };
  return { teaser: false };
}

/** Employer website hints a teaser often still carries ("Visit www.x.org"), board's own host left out. */
export function employerHints(url, text) {
  const own = hostOf(url).replace(/^www\./, '');
  const seen = new Set();
  for (const m of String(text || '').matchAll(/\b(?:https?:\/\/)?((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:ac\.uk|org\.uk|co\.uk|org|com|net|edu|gov|int|de|no|nl|eu|ch|at|fr|dk|se|fi|es|it|be|ie|au|nz|ca))(?![a-z0-9.-]*[a-z0-9])/gi)) {
    const d = m[1].toLowerCase().replace(/^www\./, '');
    if (d === own || d.endsWith('.' + own)) continue;
    seen.add(d);
  }
  return [...seen].slice(0, 5);
}

/** The brief override for runs that carry teaser jobs. Kept here so the test pins its wording. */
export const TEASER_RULE = '- A job line marked `Teaser: yes` comes from a board that shows only a teaser without an account (the JD file holds that teaser). Never sign in, register or accept terms. First find the employer\'s own posting: WebSearch the employer and role title (use the employer hints in the line), then WebFetch the employer\'s page; up to 3 web calls for this job. If you find it and it is the same role, evaluate from the employer\'s text: use the employer\'s URL in the report `**URL:**` header and the tracker, archive the employer\'s text verbatim, and add `via <board>` to the tracker notes. If you cannot find it, evaluate nothing, write nothing and report the job as failed with error "teaser only: employer posting not found". The teaser itself never counts as a job-board listing for the failure rule above.';

/** Suffix for a job line in the worker brief. */
export function teaserLineSuffix(p) {
  if (!p?.teaser) return '';
  const hints = p.teaserHints?.length ? ` | Employer hints: ${p.teaserHints.join(', ')}` : '';
  return ` | Teaser: yes (${p.teaserBoard})${hints}`;
}
