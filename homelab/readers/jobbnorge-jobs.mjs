// Usage: node local/jobbnorge-jobs.mjs <employerId> [<employerId> ...]
// Reads Jobbnorge's public search API (the one jobbnorge.no/search calls) and
// prints jobs-json-v1 for scan.mjs's local_parser. Zero auth, one request.
const ids = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
if (!ids.length) { console.error('usage: jobbnorge-jobs.mjs <employerId>...'); process.exit(2); }
const url = 'https://publicapi.jobbnorge.no/v3/jobs?' + ids.map((i) => `employer=${i}`).join('&');
const res = await fetch(url, { headers: { 'user-agent': 'career-ops local parser' }, signal: AbortSignal.timeout(20000) });
if (!res.ok) { console.error(`jobbnorge: HTTP ${res.status}`); process.exit(1); }
const body = await res.json();
if (!Array.isArray(body?.jobs)) { console.error('jobbnorge: no jobs array'); process.exit(1); }
const dmy = (s) => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined; };
const jobs = body.jobs
  .filter((j) => j?.title && /^https:\/\/www\.jobbnorge\.no\//.test(j.link || ''))
  .map((j) => ({
    title: j.title.trim(),
    url: j.link,
    company: j.employer?.trim(),
    location: (j.locations || []).map((l) => l.municipality || l.area).filter(Boolean).join(', ').concat(', Norway').replace(/^, /, ''),
    postedAt: dmy(j.publicationDate),
    closes_at: dmy(j.deadline),
    department: j.department?.trim(),
    employment_type: [j.jobScope, j.jobDuration].filter(Boolean).join(' / '),
  }));
process.stdout.write(JSON.stringify({ jobs }));
