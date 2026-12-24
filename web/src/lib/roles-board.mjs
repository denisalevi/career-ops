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
  // highlight: ["Berlin", { "label": "Norway", "pattern": "norway|norge|oslo|bergen" }, …]
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const highlights = (Array.isArray(cfg?.highlight) ? cfg.highlight : [])
    .map((h) => (typeof h === "string" ? { label: h.trim(), pattern: `\\b${esc(h.trim())}\\b` } : h && typeof h.label === "string" ? { label: h.label.trim(), pattern: String(h.pattern || `\\b${esc(h.label.trim())}\\b`) } : null))
    .filter((h) => h && h.label)
    .filter((h) => { try { new RegExp(h.pattern, "iu"); return true; } catch { return false; } });
  return { categories, regions, highlights };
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
 * @param {{ q?: string, loc?: string, regions?: string[], modes?: string[], highlighted?: "any"|"only", cats?: string[], catMode?: "any"|"all",
 *           min?: number, statuses?: string[], defence?: "any"|"only"|"hide", tooSenior?: "any"|"only"|"hide",
 *           triage?: string[], sort?: "score"|"date"|"company", dir?: "asc"|"desc" }} f
 */
export function filterAndSort(items, f = {}) {
  const words = String(f.q || "").toLowerCase().split(/\s+/).filter(Boolean);
  const loc = String(f.loc || "").toLowerCase().trim();
  const out = items.filter((it) => {
    if (words.length) {
      const hay = `${it.company} ${it.role} ${it.notes} ${it.location} ${it.place || ""} ${it.archetype} ${it.plus} ${it.minus}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (loc && !`${it.location} ${it.place || ""} ${it.region}`.toLowerCase().includes(loc)) return false;
    if (f.regions?.length && !f.regions.includes(it.region || "—")) return false;
    if (f.modes?.length && !f.modes.includes(it.mode || "mode unknown")) return false;
    if (f.highlighted === "only" && !it.highlights?.length) return false;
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

// ---------- Place and work mode ----------
// New evaluations write `**Place:** <city, country as posted>` and
// `**Work mode:** Remote | Hybrid | On-site | mode unknown` in the report header
// (house rule). Older reports get both from what the report or the archived JD
// already states, without an LLM; when nothing states the mode it stays unknown.

export const WORK_MODES = ["Remote", "Hybrid", "On-site", "mode unknown"];

const HYBRID = /\bhybrid\b|hybrides? arbeiten|teilweise (?:im )?home ?office/i;
const REMOTE = /\bfully[- ]remote\b|\b100\s?% remote\b|\bremote[- ]first\b|\bremote[- ]only\b|\bwork (?:fully )?remotely\b|\b(?:this|the) (?:role|position|job) is (?:fully )?remote\b|\bremote (?:role|position|job|work(?:ing)?)\b|^\s*(?:\*\*)?(?:work(?:place)? (?:type|mode|model)|location|arbeitsort)(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?\s*remote\b|\bmobiles arbeiten (?:zu )?100\s?%|\bvollständig remote\b/im;
const ONSITE = /\bon[- ]?site\b|\bin[- ]office\b|\boffice[- ]based\b|\bin[- ]person\b|\bvor ort\b|\bpräsenz/i;

/** One work mode from a short text that names it (a Region line, a header value), or "". */
export function modeFromShort(text) {
  const t = String(text || "");
  if (/^\s*mode unknown\s*$/i.test(t) || /^\s*unknown\s*$/i.test(t)) return "mode unknown";
  if (HYBRID.test(t)) return "Hybrid";
  if (/\bremote\b/i.test(t) && !ONSITE.test(t)) return "Remote";
  if (ONSITE.test(t) && !/\bremote\b/i.test(t)) return "On-site";
  return "";
}

/** The archived JD section of a report, or "". */
export function jdSection(content) {
  const s = String(content || "");
  const i = s.search(/^## Job Description \(archived verbatim\)/m);
  if (i < 0) return "";
  const rest = s.slice(i);
  const j = rest.slice(3).search(/^## /m);
  return j < 0 ? rest : rest.slice(0, j + 3);
}

/** Work mode the archived JD states, or "" (both remote and on-site stated → ""). */
export function modeFromJd(jd) {
  const t = String(jd || "");
  if (!t) return "";
  if (HYBRID.test(t)) return "Hybrid";
  const r = REMOTE.test(t), o = ONSITE.test(t);
  if (r && !o) return "Remote";
  if (o && !r) return "On-site";
  return "";
}

const MODE_WORDS = /\b(?:hybrid|remote|on[- ]?site|in[- ]office|office|fully|partly|mostly|days?)\b/i;

/** A place from a Region line's parenthetical, when it is short and list-like. */
function placeFromRegionLine(region) {
  const m = String(region || "").match(/\(([^)]*)\)/);
  if (!m) return "";
  const parts = m[1].split(/[;,]/).map((p) => p.trim()).filter(Boolean)
    .filter((p) => !MODE_WORDS.test(p) && !/\bnot\b|\bper\b|\bsee\b/i.test(p))
    .filter((p) => p.length <= 28 && /^[A-ZÀ-Ž]/.test(p) && p.split(/\s+/).length <= 3);
  if (!parts.length || parts.length > 3) return "";
  return parts.join(", ");
}

/** The JD's own location line ("Location: …", "Standort: …"), or "". */
function placeFromJd(jd) {
  const m = String(jd || "").match(/^\s*[-*]?\s*(?:\*\*)?(?:job )?(?:locations?|standort|arbeitsort|place of work|workplace|work location|einsatzort)(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?\s*([^\n]{2,90})$/im);
  return m ? m[1].replace(/\*\*/g, "").trim() : "";
}

/** A place without work-mode / contract words ("Berlin | Hybrid | FullTime" → "Berlin"). */
export function cleanPlace(place) {
  const parts = String(place || "").split(/\s+\|\s+/)
    .map((p) => p.replace(/\b(?:fully |100% )?(?:hybrid|remote|on[- ]?site)\b\s*[-–:]?\s*/gi, "").trim())
    .filter((p) => p && !/^(?:full[- ]?time|part[- ]?time|contract|permanent|temporary|intern(?:ship)?)$/i.test(p));
  return parts.join(" | ").replace(/^[,;\s(]+|[,;\s)]+$/g, "").trim();
}

/**
 * Place and work mode of a role. Header lines win; else what the report's Region line,
 * Location line or archived JD states. `source` says which ("header" | "derived" | "").
 */
export function placeAndMode(content, fallbackLocation = "", regionTagValue = "") {
  const s = String(content || "");
  const hPlace = headerField(s, "Place");
  const hMode = headerField(s, "Work mode");
  const region = headerField(s, "Region");
  const jd = jdSection(s);
  let place = hPlace && !/^not stated$/i.test(hPlace) ? hPlace : "";
  if (!place) place = headerField(s, "Location") || placeFromJd(jd) || placeFromRegionLine(region) || String(fallbackLocation || "").trim();
  if (!place && /^berlin$/i.test(regionTagValue)) place = "Berlin";
  place = cleanPlace(place);
  let mode = hMode ? modeFromShort(hMode) || "mode unknown" : "";
  const source = hMode ? "header" : "derived";
  if (!mode) mode = modeFromShort(region) || (/^remote$/i.test(regionTagValue) ? "Remote" : "") || modeFromJd(jd) || "mode unknown";
  return { place, mode, source };
}

/** Labels of the highlight places (config) that this role's place / location / region names. */
export function highlightsFor(text, highlights = []) {
  const t = String(text || "");
  return highlights.filter((h) => new RegExp(h.pattern, "iu").test(t)).map((h) => h.label);
}
