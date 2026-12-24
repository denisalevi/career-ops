// Nature Careers: public RSS search feeds (one per search term), jobs-json-v1 for scan.mjs.
// Usage: node local/nature-careers-jobs.mjs ["term" ...]
import { get, sleep, tag, decode, terms, print } from './_board-util.mjs';
const jobs = [];
for (const t of terms(['machine learning', 'data science'])) {
  try {
    const xml = await get(`https://www.nature.com/naturecareers/jobsrss/?keywords=${encodeURIComponent(t)}`, { accept: 'application/rss+xml,application/xml' });
    for (const it of xml.split(/<item>/i).slice(1)) {
      const full = tag(it, 'title'); const i = full.indexOf(': ');
      // The description's last non-empty line is the location (the feed keeps line breaks).
      const rawDesc = (it.match(/<description>([\s\S]*?)<\/description>/i) || [, ''])[1].replace(/<!\[CDATA\[|\]\]>/g, '');
      const place = rawDesc.split(/\r?\n/).map((l) => decode(l)).filter(Boolean).pop() || '';
      const link = tag(it, 'link').replace(/\?.*$/, '');
      jobs.push({ title: i > 0 ? full.slice(i + 2) : full, company: i > 0 ? full.slice(0, i) : 'Nature Careers', url: link, location: place.slice(0, 120), postedAt: tag(it, 'pubDate') });
    }
  } catch (e) { console.error(`nature-careers: ${t}: ${e.message}`); }
  await sleep(2000);
}
print(jobs);
