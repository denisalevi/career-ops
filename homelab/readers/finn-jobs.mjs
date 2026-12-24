// FINN.no (Norway): the public job search result page per search term, jobs-json-v1.
// Usage: node local/finn-jobs.mjs ["term" ...]
import { get, sleep, decode, terms, print } from './_board-util.mjs';
const jobs = [];
for (const t of terms(['maskinlæring', 'kunstig intelligens', 'forsker', 'machine learning'])) {
  try {
    const html = await get(`https://www.finn.no/job/search?q=${encodeURIComponent(t)}`);
    for (const m of html.matchAll(/<a[^>]*href="(https:\/\/www\.finn\.no\/job\/ad\/\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      // The card's employer and place follow the link; take the next short text lines.
      const after = decode(html.slice(m.index + m[0].length, m.index + m[0].length + 1500)).slice(0, 300);
      jobs.push({ title: decode(m[2]), url: m[1], company: 'FINN', location: '', snippet: after });
    }
  } catch (e) { console.error(`finn: ${t}: ${e.message}`); }
  await sleep(2500);
}
print(jobs.map(({ snippet, ...j }) => j));
