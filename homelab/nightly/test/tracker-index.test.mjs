import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { trackerIndex, inTracker, triesStore, normKey } from '../tracker-index.mjs';

const root = mkdtempSync(join(tmpdir(), 'ti-'));
mkdirSync(join(root, 'data/nightly'), { recursive: true }); mkdirSync(join(root, 'reports'));
writeFileSync(join(root, 'data/applications.md'), `# Applications

| # | Date | Company | Role | Score | Status | PDF | Report | Notes |
|---|------|---------|------|-------|--------|-----|--------|-------|
| 7 | 2026-12-20 | Acme Lab | Postdoc in Neural Data | 3.9/5 | Evaluated | ❌ | [012](../reports/012-acme-2026-12-20.md) | x |
| 8 | 2026-12-21 | Zürich AI | Forward Deployed Engineer | 4.1/5 | Applied | ❌ | [013](../reports/013-zai-2026-12-21.md) | y |
`);
writeFileSync(join(root, 'reports/012-acme-2026-12-20.md'), '# Evaluation: Acme\n\n**Score:** 3.9\n**URL:** https://jobs.acme.example/postdoc-1?utm=x\n');
writeFileSync(join(root, 'reports/013-zai-2026-12-21.md'), '# Evaluation: ZAI\n\n**URL:** https://zai.example/jobs/fde/\n');

test('rows by report number, by posting URL and by company + role', () => {
  const idx = trackerIndex(root);
  assert.equal(idx.byReport.get('12').n, '7'); // report number is not the tracker number
  assert.equal(inTracker(idx, { url: 'http://jobs.acme.example/postdoc-1', company: 'x', role: 'y' }).n, '7');
  assert.equal(inTracker(idx, { url: 'https://other.example/1', company: 'Zurich AI', role: 'Forward deployed engineer' }).status, 'Applied');
  assert.equal(inTracker(idx, { url: 'https://other.example/2', company: 'Acme Lab', role: 'Postdoc in Neural Data (2nd call)' }), null);
  assert.equal(normKey('Zürich  AI', 'Forward-Deployed Engineer'), normKey('zurich ai', 'forward deployed engineer'));
});

test('tries without a tracker addition are counted per URL and kept between runs', () => {
  const a = triesStore(root);
  assert.equal(a.bump('https://x.example/job/1'), 1); a.save();
  const b = triesStore(root);
  assert.equal(b.bump('https://x.example/job/1/'), 2);
  b.clear('https://x.example/job/1'); b.save();
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'data/nightly/eval-tries.json'), 'utf8')), {});
});
