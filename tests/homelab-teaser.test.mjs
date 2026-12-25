// node --test tests/homelab-*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { teaserBoard, teaserInfo, employerHints, teaserLineSuffix, TEASER_RULE } from '../homelab/nightly/teaser.mjs';

const CC = 'https://www.conservation-careers.com/job/data-analyst-2/';
const FULL = 'Freshwater Habitats Trust is looking for a Data Analyst to manage and analyse ecological datasets. '.repeat(20);

test('only known teaser boards are recognised', () => {
  assert.equal(teaserBoard(CC)?.label, 'Conservation Careers');
  assert.equal(teaserBoard('https://conservation-careers.com/job/x/')?.label, 'Conservation Careers');
  assert.equal(teaserBoard('https://jobs.example.org/job/1'), null);
  assert.equal(teaserBoard('not a url'), null);
});

test('a short Conservation Careers text is a teaser', () => {
  const r = teaserInfo(CC, 'Data Analyst. Freshwater Habitats Trust. Oxford. Closing 20 January.');
  assert.equal(r.teaser, true);
  assert.match(r.reason, /words/);
});

test('membership gate wording marks a teaser even in a long page', () => {
  const r = teaserInfo(CC, FULL + ' Become a member to view the full job description.');
  assert.equal(r.teaser, true);
  assert.equal(r.reason, 'membership gate text');
  assert.equal(teaserInfo(CC, 'Sign up to read this job. ' + FULL).teaser, true);
  assert.equal(teaserInfo(CC, 'Log in to view the rest. ' + FULL).teaser, true);
});

test('a full ad on the board is not a teaser', () => {
  assert.equal(teaserInfo(CC, FULL + " Don't forget to mention Conservation Careers in your application").teaser, false);
});

test('short text elsewhere is never called a teaser', () => {
  assert.equal(teaserInfo('https://jobs.example.org/job/1', 'tiny').teaser, false);
});

test('employer hints keep the employer site and drop the board', () => {
  const t = 'To apply: Visit www.freshwaterhabitats.org.uk for details. More at https://www.conservation-careers.com/x and fzs.org';
  assert.deepEqual(employerHints(CC, t), ['freshwaterhabitats.org.uk', 'fzs.org']);
});

test('the brief line and rule tell the worker to search the employer first', () => {
  assert.equal(teaserLineSuffix({}), '');
  assert.equal(teaserLineSuffix({ teaser: true, teaserBoard: 'Conservation Careers', teaserHints: ['fzs.org'] }), ' | Teaser: yes (Conservation Careers) | Employer hints: fzs.org');
  assert.match(TEASER_RULE, /employer's own posting/);
  assert.match(TEASER_RULE, /Never sign in/);
  assert.match(TEASER_RULE, /teaser only: employer posting not found/);
});

test('both runners wire teasers in: detection, gate bypass and brief line', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['triage-eval.mjs', 'triage-eval-catchup.mjs']) {
    const s = readFileSync(new URL(`../homelab/nightly/${f}`, import.meta.url), 'utf8');
    assert.match(s, /from '\.\/teaser\.mjs'/, f);
    assert.match(s, /teaserInfo\(p\.url, text \|\| seen\)/, f);
    assert.match(s, /filter\(\(p\) => !p\.teaser\)/, f);
    assert.match(s, /teaserLineSuffix\(p\)/, f);
    assert.match(s, /Bash\(node keyword-match\.mjs:\*\)/, f);
  }
});
