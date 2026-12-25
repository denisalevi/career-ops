// node --test tests/homelab-needle-jobs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, parseBoard } from '../homelab/readers/needle-parse.mjs';

const svg = '<svg viewBox="0 0 24 24"><path d="M1 1"></path></svg>';
const fact = (t) => `<span class="flex items-center gap-1.5 shrink-0">${svg}${t}</span>`;
const card = (board, id, title, facts, h = 'h4') => `<li><a class="group flex" href="/${board}/${id}"><div class="flex-1 min-w-0"><${h} class="text-lg">${title}</${h}><div class="flex flex-wrap">${facts.map(fact).join('')}</div></div></a></li>`;
const ID1 = 'a2649b10-cefd-458f-8b52-64b1844a6393', ID2 = '9b611e87-4ca7-4066-8ce4-dbf84dc2cd64';
const PAGE = `<html><head><title>Careers at Example Robotics</title></head><body>
<a href="https://jobs.needle.so/examplerobotics">home</a>
<h3>AI/ML</h3><ul>${card('examplerobotics', ID1, 'Founding AI Engineer, Agentic Platform (m/f/d)', ['Full-time', '<span class="truncate">Munich, Germany (On-site)</span>', '80k-120k€ + equity'])}</ul>
<ul>${card('examplerobotics', ID2, 'Robotics Engineer &amp; Autonomy', ['Full-time', 'Munich, on-site'], 'h3')}</ul>
<a href="/otherboard/${ID1}"><h4>Not this board</h4></a></body></html>`;

test('board slugs from URLs or bare names; anything else refused', () => {
  assert.equal(boardOf('https://jobs.needle.so/NaxonRobotics/abc'), 'naxonrobotics');
  assert.equal(boardOf('bayshore'), 'bayshore');
  assert.equal(boardOf('../etc'), null);
  assert.equal(boardOf('https://evil.example/x'), null);
});

test('postings with title, place, work mode, type and pay; other boards ignored', () => {
  const jobs = parseBoard(PAGE, 'examplerobotics');
  assert.equal(jobs.length, 2);
  assert.deepEqual(jobs[0], {
    title: 'Founding AI Engineer, Agentic Platform (m/f/d)',
    url: `https://jobs.needle.so/examplerobotics/${ID1}`,
    company: 'Example Robotics',
    location: 'Munich, Germany',
    workMode: 'onsite',
    employmentType: 'Full-time',
    salary: '80k-120k€ + equity',
  });
  assert.equal(jobs[1].title, 'Robotics Engineer & Autonomy');
  assert.equal(jobs[1].location, 'Munich');
  assert.equal(jobs[1].workMode, 'onsite');
});

test('an empty or foreign page gives no postings', () => {
  assert.deepEqual(parseBoard('<html><title>Needle</title></html>', 'x'), []);
});
