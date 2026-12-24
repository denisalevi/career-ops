// Helmholtz Association: the two public XML job exports on helmholtz.de (all centres),
// jobs-json-v1. scan.mjs applies title_filter, so this prints every posting.
import { get, sleep, tag, print } from './_board-util.mjs';
// All centres are in Germany except a few field stations; say so for the location filter.
const withCountry = (l) => (!l ? 'Germany' : /germany|deutschland/i.test(l) ? l : `${l}, Germany`);
const jobs = [];
try {
  const xml = await get('https://helmholtz.de/en/xml-export-nature', { accept: 'application/xml' });
  for (const j of xml.split(/<job>/i).slice(1)) {
    const url = tag(j, 'url') || tag(j, 'applicationUrl') || tag(j, 'link');
    jobs.push({ title: tag(j, 'title'), company: tag(j, 'employerName') || 'Helmholtz', url, location: withCountry(tag(j, 'location') || tag(j, 'city')), requisition_id: tag(j, 'requisitionNumber') });
  }
} catch (e) { console.error(`helmholtz (nature export): ${e.message}`); }
await sleep(2000);
try {
  const xml = await get('https://www.helmholtz.de/hochschul-jobde/', { accept: 'application/xml' });
  for (const j of xml.split(/<job>/i).slice(1)) jobs.push({ title: tag(j, 'title'), company: tag(j, 'institute') || 'Helmholtz', url: tag(j, 'url'), location: withCountry(tag(j, 'location')) });
} catch (e) { console.error(`helmholtz (hochschul-job export): ${e.message}`); }
print(jobs);
