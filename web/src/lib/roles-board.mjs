// Roles board (homelab addition): every evaluated role as a card, with filters
// that combine and a sort that survives them. Pure functions only, so `node --test`
// can import them; the page and the component call these.
//
// Categories come from the archetype the evaluation already wrote into each report
// (`**Archetype:**` header, else the "Detected archetype" row). No LLM call: the
// free text is matched against the per-install category patterns, and a role gets
// every category its text names. Categories and region tags are per install:
// config/roles-board.json (git-ignored; see config/roles-board.example.json).

export const DEFAULT_REGIONS = ["Remote", "Europe", "Outside"];

/**
 * Normalize a roles-board config ({ categories: [{ id, label, pattern }], regions: [..] }).
 * Returns plain data (safe to pass to a client component); a bad pattern is dropped.
 */
export function normalizeConfig(cfg) {
  const cats = Array.isArray(cfg?.categories) ? cfg.categories : [];
  const categories = cats
    .filter((c) => c && typeof c.id === "string" && typeof c.pattern === "string")
    .filter((c) => { try { new RegExp(c.pattern, "i"); return true; } catch { return false; } })
    .map((c) => ({ id: c.id, label: String(c.label || c.id), pattern: c.pattern }));
  const regions = Array.isArray(cfg?.regions) && cfg.regions.length
    ? cfg.regions.filter((r) => typeof r === "string" && r.trim()).map((r) => r.trim())
    : DEFAULT_REGIONS;
  return { categories, regions };
}

/** Category ids a report's archetype text names (several allowed, in config order). */
export function categoriesFor(archetypeText, categories = []) {
  const text = String(archetypeText || "");
  if (!text.trim()) return [];
  return categories.filter((c) => new RegExp(c.pattern, "i").test(text)).map((c) => c.id);
}

/** The archetype text of a report: the header line, else the Role Summary row. */
export function archetypeText(content) {
  const s = String(content || "");
  const head = s.match(/^\*\*Archetype:\*\*\s*(.+)$/m);
  if (head) return head[1].trim();
  const row = s.match(/^\|\s*(?:Detected )?archetype\s*\|\s*(.+?)\s*\|\s*$/im);
  return row ? row[1].trim() : "";
}

/** A `**Label:** value` header line of a report, or "". */
export function headerField(content, label) {
  const re = new RegExp(`^\\*\\*${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\*\\*\\s*(.+)$`, "m");
  const m = String(content || "").match(re);
  return m ? m[1].trim() : "";
}

/** Region tag the evaluation put in the tracker notes ([Berlin], [Remote], …), or "". */
export function regionTag(notes, regions = DEFAULT_REGIONS) {
  const tags = [...String(notes || "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim().toLowerCase());
  for (const t of tags) {
    const hit = regions.find((r) => r.toLowerCase() === t);
    if (hit) return hit;
  }
  return "";
}

/** Flags from the tracker notes. */
export function flagsFor(notes) {
  const n = String(notes || "");
  const triage = n.match(/\[triage:\s*(worth|maybe|skip)\]/i);
  return {
    defence: /\[DEFENCE\]/i.test(n),
    tooSenior: /too senior/i.test(n),
    triage: triage ? triage[1].toLowerCase() : "",
  };
}

const num = (s) => {
  const m = String(s || "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
};

/**
 * Filter then sort. Every filter combines with every other; the sort is applied
 * after filtering, so a filter never loses the chosen order.
 * @param {any[]} items  board items (see app/roles/page.tsx)
 * @param {{ q?: string, loc?: string, regions?: string[], cats?: string[], catMode?: "any"|"all",
 *           min?: number, statuses?: string[], defence?: "any"|"only"|"hide", tooSenior?: "any"|"only"|"hide",
 *           triage?: string[], sort?: "score"|"date"|"company", dir?: "asc"|"desc" }} f
 */
export function filterAndSort(items, f = {}) {
  const words = String(f.q || "").toLowerCase().split(/\s+/).filter(Boolean);
  const loc = String(f.loc || "").toLowerCase().trim();
  const out = items.filter((it) => {
    if (words.length) {
      const hay = `${it.company} ${it.role} ${it.notes} ${it.location} ${it.archetype} ${it.plus} ${it.minus}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (loc && !`${it.location} ${it.region}`.toLowerCase().includes(loc)) return false;
    if (f.regions?.length && !f.regions.includes(it.region || "—")) return false;
    if (f.cats?.length) {
      const has = (c) => (c === "none" ? it.categories.length === 0 : it.categories.includes(c));
      if (f.catMode === "all" ? !f.cats.every(has) : !f.cats.some(has)) return false;
    }
    if (Number.isFinite(f.min) && f.min > 0 && !(num(it.score) >= f.min)) return false;
    if (f.statuses?.length && !f.statuses.includes(it.status)) return false;
    if (f.defence === "only" && !it.flags.defence) return false;
    if (f.defence === "hide" && it.flags.defence) return false;
    if (f.tooSenior === "only" && !it.flags.tooSenior) return false;
    if (f.tooSenior === "hide" && it.flags.tooSenior) return false;
    if (f.triage?.length && !f.triage.includes(it.flags.triage || "—")) return false;
    return true;
  });
  const dir = f.dir === "asc" ? 1 : -1;
  const key = f.sort || "score";
  const cmp = (a, b) => {
    if (key === "company") return a.company.localeCompare(b.company) * dir || num(b.score) - num(a.score);
    if (key === "date") return (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) * dir || num(b.score) - num(a.score);
    const sa = num(a.score), sb = num(b.score);
    const va = Number.isFinite(sa) ? sa : -1, vb = Number.isFinite(sb) ? sb : -1;
    return (va - vb) * dir || (a.date < b.date ? 1 : -1);
  };
  return out.sort(cmp);
}
