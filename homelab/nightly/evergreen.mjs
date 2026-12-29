// Postings a tracked employer has listed for a long time. scan.mjs with
// `posting_age_tracked_companies: flag` keeps them instead of dropping them for
// age, and marks the pipeline line `note: open since YYYY-MM-DD, possibly
// evergreen`. The nightly passes that flag to the evaluation worker.

/** The open-since date (or 'unknown') when a pipeline line carries the flag, else null. */
export function evergreenSince(line) {
  const m = String(line || '').match(/note:[^|]*\bopen (?:since (\d{4}-\d{2}-\d{2})|a long time), possibly evergreen/i);
  return m ? (m[1] || 'unknown') : null;
}

/** Suffix for a job line in the worker brief. */
export function evergreenLineSuffix(p) {
  return p?.evergreen ? ` | Open since: ${p.evergreen} (possibly evergreen)` : '';
}

export const EVERGREEN_RULE = '- A job line marked `Open since: <date> (possibly evergreen)` is still listed by the employer but has been open a long time. Evaluate it normally (never lower the score for age alone), put `[open since <date>, possibly evergreen]` in the tracker notes right after the triage tag, add a `**Open since:** <date> (possibly evergreen)` line to the report header after **Work mode:**, and mention in Block G that the listing may be evergreen or stale, so the candidate can confirm with the employer before investing time.';
