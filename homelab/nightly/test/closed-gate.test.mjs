// node --test homelab/nightly/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLiveness, decide, textSignals, titleCoverage, crawlerHint, closureSnippet, gate } from '../closed-gate.mjs';

const JD = 'We are hiring a Machine Learning Engineer to join our platform team. ' + 'You will build and ship models, own evaluation, and work with product. '.repeat(40);

test('parseLiveness reads verdict lines and reasons', () => {
  const out = parseLiveness([
    'Checking 3 URL(s)...',
    '',
    '✅ active           https://a.example/job/1',
    '❌ expired    (api) https://b.example/job/2',
    '           ATS API 404 — posting removed',
    '⚠️ uncertain        https://c.example/job/3',
    '           redirected to https://c.example/en — job id "3" missing from final URL',
    'Results: 1 active  1 expired  1 uncertain',
  ].join('\n'));
  assert.equal(out.get('https://a.example/job/1').result, 'active');
  assert.equal(out.get('https://b.example/job/2').reason, 'ATS API 404 — posting removed');
  assert.match(out.get('https://c.example/job/3').reason, /missing from final URL/);
});

test('titleCoverage ignores seniority and gender tags', () => {
  assert.equal(titleCoverage('Senior Machine Learning Engineer (m/w/d)', JD), 1);
  assert.equal(titleCoverage('Quantum Chemist', JD), 0);
});

test('a live page that names the role is open without a model look', () => {
  const sig = textSignals({ url: 'https://a.example/job/1', role: 'Machine Learning Engineer', text: JD });
  assert.equal(decide({ result: 'active' }, sig).verdict, 'open');
});

test('an expired liveness verdict is closed', () => {
  const sig = textSignals({ url: 'u', role: 'Machine Learning Engineer', text: JD });
  assert.equal(decide({ result: 'expired', reason: 'HTTP 404' }, sig).verdict, 'closed');
});

test('a redirect to the careers home page is asked, never dropped on its own', () => {
  const sig = textSignals({ url: 'u', role: 'Machine Learning Engineer', text: JD });
  const d = decide({ result: 'uncertain', reason: 'redirected to https://x.example/en — job id "1" missing from final URL' }, sig);
  assert.equal(d.verdict, 'ask');
  assert.match(crawlerHint({ result: 'uncertain', reason: 'redirected to https://x.example/en — job id "1" missing from final URL' }), /redirected to https:\/\/x\.example\/en/);
});

test('closure wording in several languages is noticed', () => {
  for (const t of ['Sorry, deze publicatie is niet langer beschikbaar.', 'Diese Stelle ist derzeit nicht veröffentlicht.', 'This position is currently not published.', 'Sorry, this position is not posted any longer.']) {
    assert.ok(textSignals({ url: 'u', role: 'x', text: JD + ' ' + t }).softClosed, t);
    assert.match(closureSnippet(JD + ' ' + t), /contains/);
  }
});

test('short or thin pages are asked, not called open', () => {
  const sig = textSignals({ url: 'u', role: 'Machine Learning Engineer', text: 'Machine Learning Engineer. Cookie settings. Search jobs.' });
  assert.equal(decide({ result: 'active' }, sig).verdict, 'ask');
});

test('without a model answer an unsure role stays open', async () => {
  const items = [{ key: 'k1', url: 'https://c.example/job/3', company: 'C', role: 'Machine Learning Engineer', text: JD }];
  const live = new Map([['https://c.example/job/3', { result: 'uncertain', reason: 'content present but no visible apply control found' }]]);
  const { res } = await gate(items, live, { haiku: false });
  assert.equal(res.get('k1').verdict, 'open');
});
