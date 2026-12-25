// node --test tests/homelab-*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLiveness, decide, textSignals, titleCoverage, crawlerHint, closureSnippet, gate } from '../homelab/nightly/closed-gate.mjs';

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

// ---------- location check ----------
import { clearlyOutsideEurope, locationVerdict, headLocationVerdict, ldLocations } from '../homelab/nightly/closed-gate.mjs';
// A filter like a European location_filter: passes European places and bare remote.
const euFilter = (l) => /berlin|germany|london|united kingdom|france|paris|netherlands|norway|oslo|lisbon|portugal|europe|emea|^remote$/i.test(String(l)) && !/united states|usa|canada|india/i.test(String(l));

test('clearly outside Europe: US states, Canada, India; not European places or DE/NL codes', () => {
  for (const l of ['Boston, MA', 'New York, NY 10001', 'Toronto, Ontario, Canada', 'Bengaluru, Karnataka', 'Austin, TX', 'Remote United States']) assert.ok(clearlyOutsideEurope(l), l);
  for (const l of ['Leipzig, DE', 'Zwaag, NH, NL', 'Vilnius, Lithuania', 'Prague', 'Remote (Europe)', 'WHO ARE WE?', '']) assert.ok(!clearlyOutsideEurope(l), l);
  assert.ok(clearlyOutsideEurope('', 'US'));
  assert.ok(!clearlyOutsideEurope('', 'NO'));
});

test('locationVerdict keeps mixed lists, unknown and unlisted European places', () => {
  assert.equal(locationVerdict({ known: 'London, UK, Berlin, MD, USA' }, euFilter).outside, false);
  assert.equal(locationVerdict({ known: 'Vilnius, Lithuania' }, euFilter).outside, false);
  assert.equal(locationVerdict({ known: '' }, euFilter).outside, false);
  assert.equal(locationVerdict({ known: 'Cleveland, OH, United States' }, euFilter).outside, true);
});

test('JSON-LD: a US jobLocation is outside, remote open to Europe is kept', () => {
  const us = '<script type="application/ld+json">{"@type":"JobPosting","jobLocation":{"address":{"addressLocality":"Denver","addressRegion":"CO","addressCountry":"US"}}}</script>';
  assert.equal(locationVerdict({ ld: ldLocations(us) }, euFilter).outside, true);
  const remote = '<script type="application/ld+json">{"@type":"JobPosting","jobLocationType":"TELECOMMUTE","applicantLocationRequirements":{"@type":"Country","name":"Germany"},"jobLocation":{"address":{"addressCountry":"US"}}}</script>';
  assert.equal(locationVerdict({ ld: ldLocations(remote) }, euFilter).outside, false);
});

test('page head: a US location line is outside unless the page also names an allowed place', () => {
  assert.equal(headLocationVerdict('Nurse Scientist\nLocation: Houston, TX | FullTime\n\nAbout us', euFilter).outside, true);
  assert.equal(headLocationVerdict('Engineer\nOffice: Dubai\nRemote: France · Germany\n\nAbout us', euFilter).outside, false);
  assert.equal(headLocationVerdict('Engineer\nLocation: New York\n\nWe also hire in Berlin, Germany.', euFilter).outside, false);
  assert.equal(headLocationVerdict('Research Fellow\n\n- No omics experience (RNA-Seq, ATAC-Seq, MS) and a long line here', euFilter).outside, false);
});

test('works with a block-list filter as well as an allow list', () => {
  // Block-list style: everything passes except places outside Europe it names.
  const blockFilter = (l) => !/united states|usa|canada|india|australia|china/i.test(String(l));
  for (const f of [euFilter, blockFilter]) {
    for (const known of ['Boston, MA, USA', 'Houston TX', 'Sydney, Australia', 'Austin, TX'])
      assert.equal(locationVerdict({ known }, f).outside, true, `${known} should be outside`);
    for (const known of ['Antarctica', 'Kerguelen Islands', 'Crozet', 'South Georgia', 'Svalbard, Norway', 'Neumayer Station III', 'Tromsø, Norway', 'Cambridge, United Kingdom', 'Zwaag, NH, NL', 'Tbilisi, Georgia', 'Vilnius, Lithuania', 'London, UK, Berlin, MD, USA'])
      assert.equal(locationVerdict({ known }, f).outside, false, `${known} should be kept`);
    assert.equal(headLocationVerdict('Nurse\nLocation: Boston, MA, USA\n\nAbout us', f).outside, true);
    assert.equal(headLocationVerdict('Field engineer\nLocation: Neumayer Station III, Antarctica\n\nAbout us', f).outside, false);
  }
});

// ---------- always keep ----------
import { alwaysKeepMatcher, LOCATION_REASON } from '../homelab/nightly/always-keep.mjs';
test('always_keep: Marion Island kept with the list, dropped without', () => {
  const keep = alwaysKeepMatcher(['Antarctic', 'Marion Island', 'Überwinterung', 'overwinter']);
  const none = alwaysKeepMatcher([]);
  assert.equal(locationVerdict({ known: 'Marion Island, South Africa' }, euFilter, keep).outside, false);
  assert.equal(locationVerdict({ known: 'Marion Island, South Africa' }, euFilter, none).outside, true);
  // the title counts too
  assert.equal(locationVerdict({ known: 'Cape Town, South Africa', title: 'Überwinterung Expedition Engineer' }, euFilter, keep).outside, false);
  assert.equal(headLocationVerdict('Station Engineer\nLocation: Hobart, Australia\n\nSub-Antarctic overwinter season', euFilter, keep).outside, false);
  assert.equal(headLocationVerdict('Station Engineer\nLocation: Hobart, Australia\n\nAbout us', euFilter, none).outside, true);
  assert.equal(keep('Antarctica Logistics'), '', 'whole words only');
  assert.ok(LOCATION_REASON.test('US-only role, outside Europe'));
});
