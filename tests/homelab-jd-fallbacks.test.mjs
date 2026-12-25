// node --test tests/homelab-jd-fallbacks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phenomParts, phenomRetryUrl, phenomDdo, phenomJob, oracleRestUrl, oracleJob, isCsbShell, htmlToText, readFallback } from '../homelab/nightly/jd-fallbacks.mjs';

const BODY = '<p>You will build agentic AI systems with customers.</p><ul><li>Python</li><li>LLMs</li></ul>' + '<p>We deploy machine learning into production for enterprise clients across Europe.</p>'.repeat(25);
const ddoPage = (job) => `<html><script>var phApp = phApp || {}; phApp.ddo = ${JSON.stringify({ jobDetail: { data: { job } }, siteConfig: { x: 'a "quoted" } brace' } })}; phApp.other = 1;</script></html>`;
const JOB = { title: 'Forward Deployed AI Engineer', location: 'Bracknell, United Kingdom', type: 'Full time', postedDate: '2026-12-03T00:00:00.000+0000', description: BODY };

test('Phenom job URLs and the country-path retry', () => {
  assert.deepEqual(phenomParts('https://careers.tdsynnex.com/global/en/job/R58775/Forward-Deployed-AI-Engineer'), { origin: 'https://careers.tdsynnex.com', site: 'global', lang: 'en', id: 'R58775' });
  assert.equal(phenomParts('https://example.org/jobs/1'), null);
  assert.equal(phenomRetryUrl('https://careers.tdsynnex.com/global/en/job/R58775/x', 'https://careers.tdsynnex.com/us/en'), 'https://careers.tdsynnex.com/us/en/job/R58775');
  assert.equal(phenomRetryUrl('https://jobs.pwc.co.uk/global/en/job/773643WD/x', 'https://jobs.pwc.co.uk/uk/en/'), 'https://jobs.pwc.co.uk/uk/en/job/773643WD');
  assert.equal(phenomRetryUrl('https://a.example/global/en/job/1/x', 'https://a.example/global/en/job/1/x'), null, 'no redirect, no retry');
  assert.equal(phenomRetryUrl('https://a.example/global/en/job/1/x', 'https://other.example/us/en'), null, 'never another host');
});

test('phApp.ddo is parsed with strings holding braces, and a home page holds no job', () => {
  assert.equal(phenomDdo(ddoPage(JOB)).siteConfig.x, 'a "quoted" } brace');
  const j = phenomJob(ddoPage(JOB));
  assert.equal(j.title, 'Forward Deployed AI Engineer');
  assert.match(j.text, /^Forward Deployed AI Engineer\nBracknell, United Kingdom\nFull time\nPosted: 2026-12-03/);
  assert.match(j.text, /- Python\n- LLMs/);
  assert.equal(phenomJob(ddoPage(undefined)), null);
  assert.equal(phenomJob('<html>no ddo</html>'), null);
});

test('Oracle HCM job pages map to the REST endpoint and its fields', () => {
  assert.equal(oracleRestUrl('https://eoct.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/careers/job/6715'),
    'https://eoct.fa.em2.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%226715%22,siteNumber=CX_1');
  assert.match(oracleRestUrl('https://x.oraclecloud.com/hcmUI/CandidateExperience/fr/sites/CX_2/job/9'), /siteNumber=CX_2$/);
  assert.equal(oracleRestUrl('https://example.org/job/1'), null);
  const j = oracleJob({ items: [{ Title: 'Chef de Projet R&D', PrimaryLocation: 'Marsac', secondaryLocations: [{ Name: 'Cornillé' }], ExternalDescriptionStr: '<p>Votre mission</p>', ExternalQualificationsStr: '<p>Votre profil</p>' }] });
  assert.equal(j.location, 'Marsac / Cornillé');
  assert.match(j.text, /Votre mission\n*\s*Votre profil/);
  assert.equal(oracleJob({ items: [] }), null);
});

test('candidateui shells are recognised and entities decoded', () => {
  assert.equal(isCsbShell('<div><csb-loader path="de_DE" page="posting"></csb-loader></div>'), true);
  assert.equal(isCsbShell('<div>plain</div>'), false);
  assert.equal(htmlToText('<p>R&amp;D&nbsp;team</p><script>x()</script>'), 'R&D team');
});

const fake = (routes) => async (u) => {
  const r = routes[u];
  if (!r) throw new Error('unexpected fetch ' + u);
  return { status: r.status || 200, ok: (r.status || 200) < 400, url: r.url || u, text: async () => r.body || '', json: async () => JSON.parse(r.body) };
};

test('readFallback: redirect to home page → country path; 410 → closed; bot check → miss', async () => {
  const u = 'https://careers.tdsynnex.com/global/en/job/R58775/Forward-Deployed-AI-Engineer';
  const r = await readFallback(u, { fetchImpl: fake({ [u]: { url: 'https://careers.tdsynnex.com/us/en', body: ddoPage(undefined) }, 'https://careers.tdsynnex.com/us/en/job/R58775': { body: ddoPage(JOB) } }), browser: null });
  assert.equal(r.method, 'phenom-country-path');
  assert.equal(r.url, 'https://careers.tdsynnex.com/us/en/job/R58775');
  const g = 'https://jobs.pwc.co.uk/global/en/job/776808WD/x';
  const c = await readFallback(g, { fetchImpl: fake({ [g]: { url: 'https://jobs.pwc.co.uk/uk/en', body: ddoPage(undefined) }, 'https://jobs.pwc.co.uk/uk/en/job/776808WD': { status: 410 } }), browser: null });
  assert.equal(c.closed, true);
  const d = 'https://a.example/job/1';
  assert.equal((await readFallback(d, { fetchImpl: fake({ [d]: { status: 410 } }) })).closed, true);
  const b = 'https://b.example/job/2';
  assert.equal((await readFallback(b, { fetchImpl: fake({ [b]: { status: 403, body: '<title>Just a moment...</title>' } }), browser: () => { throw new Error('no browser on a bot check'); } })).miss, 'bot check');
});

test('readFallback: a csb shell is read through the shadow-DOM browser hook', async () => {
  const u = 'https://jobs.bechtle.com/job/Automation-Engineer/84078-de_DE';
  const text = 'Automation Engineer Hamburg. ' + 'Du entwickelst interne Anwendungen und Workflows. '.repeat(40);
  const r = await readFallback(u, { fetchImpl: fake({ [u]: { body: '<csb-loader page="posting"></csb-loader>' } }), browser: async () => text });
  assert.equal(r.method, 'shadow-dom');
});

test('both runners call the fallback reader before giving up, and honour its closed verdict', () => {
  for (const f of ['triage-eval.mjs', 'triage-eval-catchup.mjs']) {
    const s = readFileSync(new URL(`../homelab/nightly/${f}`, import.meta.url), 'utf8');
    assert.match(s, /jd-fallbacks\.mjs/, f);
    assert.match(s, /fb\.closed/, f);
  }
});
