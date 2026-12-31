import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { trackerIndex, inTracker, triesStore, normKey } from '../homelab/nightly/tracker-index.mjs';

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

import { samePosting, sameEmployer, canonUrl, titleKey, repeatsWithin } from '../homelab/nightly/tracker-index.mjs';

test('one posting through two sources: language pages, another employer name, gender tags', () => {
  // Hereon: German and English page of one vacancy, employer named with and without the town
  assert.ok(samePosting(
    { company: 'Helmholtz-Zentrum Hereon', role: 'Postdoc: Agentic AI for Self-Driving Labs in Materials Science', location: 'Geesthacht, Germany', url: 'https://www.hereon.de/cms60/career/vacancies/031360/index.php.de' },
    { company: 'Helmholtz-Zentrum Hereon (Geesthacht)', role: 'Postdoc: Agentic AI for Self-Driving Labs in Materials Science', location: 'Geesthacht (near Hamburg), Germany', url: 'https://www.hereon.de/cms60/career/vacancies/031360/index.php.en' }));
  // UFZ: English and German name, (f/m/x) vs (d/m/w), umantis Description/1 vs /2
  assert.ok(samePosting(
    { company: 'Helmholtz Centre for Environmental Research (UFZ)', role: 'Research Software Engineer (f/m/x) Agentic AI', location: 'Halle (Saale), Germany', url: 'https://recruitingapp-5128.de.umantis.com/Vacancies/3499/Description/2' },
    { company: 'Helmholtz-Zentrum für Umweltforschung (UFZ)', role: 'Research Software Engineer (d/m/w) Agentic AI', location: 'Halle/Saale, Germany', url: 'https://recruitingapp-5128.de.umantis.com/Vacancies/3499/Description/1' }));
  // the UFZ pair matches on names and title alone, without the URLs
  assert.ok(samePosting(
    { company: 'Helmholtz Centre for Environmental Research (UFZ)', role: 'Research Software Engineer (f/m/x) Agentic AI', location: 'Halle (Saale), Germany' },
    { company: 'Helmholtz-Zentrum für Umweltforschung - UFZ', role: 'Research Software Engineer (d/m/w) Agentic AI', location: '' }));
  // a Jülich postdoc listed by the centre and by a network's job board (other employer name, same town)
  assert.ok(samePosting(
    { company: 'Forschungszentrum Jülich', role: 'Postdoc (m/w/d) – Computational Neuroscience of Large-Scale Brain Models', location: 'Jülich, Germany', url: 'https://www.fz-juelich.de/en/careers/jobs/2026-123' },
    { company: 'Bernstein Network Computational Neuroscience', role: 'Postdoc – Computational Neuroscience of Large-Scale Brain Models (all genders)', location: 'Jülich', url: 'https://bernstein-network.de/en/jobs/postdoc-juelich' }));
  assert.equal(canonUrl('https://www.hereon.de/cms60/career/vacancies/031360/index.php.en'), canonUrl('https://www.hereon.de/cms60/career/vacancies/031360/index.php.de'));
  assert.equal(canonUrl('https://www.hzdr.de/job2347e'), canonUrl('https://www.hzdr.de/job2347'));
  assert.notEqual(canonUrl('https://www.hzdr.de/job2347'), canonUrl('https://www.hzdr.de/job2346'));
  assert.equal(titleKey('Research Software Engineer (d/m/w) Agentic AI'), titleKey('Research Software Engineer (f/m/x) Agentic AI'));
});

test('distinct roles at one employer, or one title at two employers, stay apart', () => {
  const hzdr = 'Helmholtz-Zentrum Dresden-Rossendorf - HZDR - Helmholtz Association';
  assert.ok(!samePosting({ company: hzdr, role: 'Postdoc (f/m/d) / Computational Physicist (f/m/d) - Thermal transport', location: 'Dresden, Germany' },
    { company: hzdr, role: 'Postdoc (f/m/d) / Computational Physicist (f/m/d) - Laser Models', location: 'Dresden, Germany' }));
  assert.ok(!samePosting({ company: 'Algolia', role: 'Solutions Architect', location: 'France, Remote' }, { company: 'Algolia', role: 'Solutions Architect', location: 'London, UK' }));
  assert.ok(!samePosting({ company: 'Charité', role: 'Postdoctoral Researcher', location: 'Berlin' }, { company: 'Max Delbrück Center', role: 'Postdoctoral Researcher', location: 'Berlin' }));
  assert.ok(!sameEmployer('Zürich AI', 'Mistral AI'));
  assert.ok(!sameEmployer('GFZ Helmholtz-Zentrum für Geoforschung', 'Helmholtz-Zentrum Hereon'));
  assert.ok(sameEmployer('GFZ', 'GFZ Helmholtz-Zentrum für Geoforschung'));
  const q = [{ id: 'a', company: 'Hereon', role: 'Postdoc: Agentic AI for Self-Driving Labs', location: 'Geesthacht' },
    { id: 'b', company: 'Helmholtz-Zentrum Hereon (Geesthacht)', role: 'Postdoc: Agentic AI for Self-Driving Labs', location: '' },
    { id: 'c', company: 'Hereon', role: 'Postdoc: Corrosion Inhibition of Magnesium Alloys', location: 'Geesthacht' }];
  assert.deepEqual([...repeatsWithin(q).keys()], ['b']);
});

test('same company and title in another city is another role', () => {
  const r = mkdtempSync(join(tmpdir(), 'ti-loc-'));
  mkdirSync(join(r, 'reports'));
  mkdirSync(join(r, 'data'));
  writeFileSync(join(r, 'data/applications.md'), `| # | Date | Company | Role | Score | Status | PDF | Report | Notes |
|---|------|---------|------|-------|--------|-----|--------|-------|
| 5 | 2026-12-29 | Example Lab | Forward Deployed Engineer | 3.7/5 | Evaluated | ❌ | [050](../reports/050-ex-2026-12-29.md) | x |
`);
  writeFileSync(join(r, 'reports/050-ex-2026-12-29.md'), '# Evaluation\n\n**Place:** London, UK\n**URL:** https://boards.example/jobs/1\n');
  const idx = trackerIndex(r);
  const role = { company: 'Example Lab', role: 'Forward Deployed Engineer' };
  assert.equal(inTracker(idx, { ...role, url: 'https://boards.example/jobs/2', location: 'Munich, Germany' }), null);
  assert.equal(inTracker(idx, { ...role, url: 'https://boards.example/jobs/3', location: 'Paris, France' }), null);
  assert.equal(inTracker(idx, { ...role, url: 'https://boards.example/jobs/4', location: 'London' }).n, '5');
  assert.equal(inTracker(idx, { ...role, url: 'https://boards.example/jobs/5', location: '' }).n, '5'); // place unknown: still one role
});
