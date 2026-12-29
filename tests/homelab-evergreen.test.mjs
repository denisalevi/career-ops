// node --test tests/homelab-evergreen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { postingAgeTrackedMode, evergreenNote, formatPipelineOffer } from '../scan.mjs';
import { evergreenSince, evergreenLineSuffix, EVERGREEN_RULE } from '../homelab/nightly/evergreen.mjs';

test('posting_age_tracked_companies defaults to filter', () => {
  assert.equal(postingAgeTrackedMode(undefined), 'filter');
  assert.equal(postingAgeTrackedMode('filter'), 'filter');
  assert.equal(postingAgeTrackedMode('nonsense'), 'filter');
  assert.equal(postingAgeTrackedMode(' Flag '), 'flag');
});

test('evergreenNote names the open-since date and keeps an existing note', () => {
  const postedAt = Date.parse('2024-11-05T19:54:35Z');
  assert.equal(evergreenNote({ postedAt }), 'open since 2024-11-05, possibly evergreen');
  assert.equal(evergreenNote({ postedAt, note: 'curated' }), 'curated; open since 2024-11-05, possibly evergreen');
  assert.equal(evergreenNote({}), 'open a long time, possibly evergreen');
});

test('the nightly reads the flag back from a pipeline line', () => {
  const offer = { url: 'https://example.jobs.personio.com/job/1', company: 'Example', title: 'Forward Deployed Engineer', location: 'Berlin', postedAt: Date.parse('2024-11-05T00:00:00Z') };
  offer.note = evergreenNote(offer);
  const line = formatPipelineOffer(offer);
  assert.match(line, /\| posted: 2024-11-05 \| note: open since 2024-11-05, possibly evergreen$/);
  assert.equal(evergreenSince(line), '2024-11-05');
  assert.equal(evergreenSince('- [ ] https://x.example/1 | X | Role | Berlin | posted: 2026-12-20'), null);
  assert.equal(evergreenLineSuffix({ evergreen: '2024-11-05' }), ' | Open since: 2024-11-05 (possibly evergreen)');
  assert.equal(evergreenLineSuffix({}), '');
  assert.match(EVERGREEN_RULE, /never lower the score for age alone/);
});
