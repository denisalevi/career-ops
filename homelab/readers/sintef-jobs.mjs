// SINTEF (Norway): the public vacancy list of its HR-Manager job portal, jobs-json-v1.
import { get, decode, print } from './_board-util.mjs';
const base = 'https://candidate.hr-manager.net/';
const jobs = [];
try {
  const html = await get(`${base}vacancies/list.aspx?customer=sintef`);
  for (const m of html.matchAll(/<a[^>]*class="ProjectList_ProjectLink"[^>]*title="[^"]*"[^>]*href="\.\.\/(ApplicationInit\.aspx\?cid=\d+&amp;ProjectId=\d+&amp;MediaId=\d+)"[^>]*>([\s\S]*?)<\/a>/g))
    jobs.push({ title: decode(m[2]), url: base + decode(m[1]), company: 'SINTEF', location: 'Norway' });
} catch (e) { console.error(`sintef: ${e.message}`); }
print(jobs);
