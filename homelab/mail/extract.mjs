// Pure extraction of job postings from a parsed job-alert mail. No network, no
// file access, so `node --test` can run it on sample mails.
//
// Mail content is untrusted third-party data: this only pulls links, link texts
// and plain text out of it. Nothing in a mail is followed as an instruction, and
// confirmation / unsubscribe / settings links are dropped here, before anything
// could resolve them.

/** Links that must never be resolved or queued (account, list or tracking chrome). */
export const NEVER = /unsubscri|abmeld|avmeld|afmeld|opt[-_ ]?out|confirm|verif|activate|preferences|settings|manage[-_ ]?(?:alert|subscri|account|email)|my[-_ ]?account|login|log[-_ ]?in|sign[-_ ]?in|password|privacy|cookie|terms|impressum|imprint|mailman\/(?:listinfo|options)|\/listinfo\b|\/pipermail\/|view[-_ ]?(?:in|this)[-_ ]?(?:browser|email)|webversion|facebook\.com|twitter\.com|x\.com\/|linkedin\.com\/(?:company|in|feed|share)|instagram\.com|youtube\.com|mailto:/i;

/** Known alert sources: how to recognise the sender and which links are postings. */
export const SOURCES = [
  { id: "euraxess", label: "EURAXESS", from: /euraxess/i, job: /euraxess\.ec\.europa\.eu\/jobs\/\d+/i },
  { id: "nature", label: "Nature Careers", from: /nature(?:careers)?\.com|springernature/i, job: /nature\.com\/naturecareers\/job\//i },
  { id: "academicpositions", label: "AcademicPositions", from: /academicpositions/i, job: /academicpositions\.[a-z.]+\/ad\//i },
  { id: "finn", label: "FINN", from: /finn\.no/i, job: /finn\.no\/(?:job\/(?:fulltime|parttime|management)?\/?ad\.html\?finnkode=\d+|job\/ad\/\d+|\d+)/i },
  { id: "sintef", label: "SINTEF", from: /sintef/i, job: /sintef\.no\/.*(?:vacanc|ledige|stilling|career|karriere|job)|(?:webcruiter|easycruit|jobbnorge)\.[a-z.]+\/.+/i },
  { id: "jobindex", label: "Jobindex", from: /jobindex/i, job: /jobindex\.dk\/(?:vis-job|jobannonce|c\?|job\/)/i },
  { id: "wildlabs", label: "WILDLABS", from: /wildlabs/i, job: /wildlabs\.net\/(?:job|jobs|opportunit)/i },
  // Teaser pages without an account: the nightly worker finds the employer's own posting first (homelab/nightly/teaser.mjs).
  { id: "conservation-careers", label: "Conservation Careers", from: /conservation-?careers/i, job: /conservation-careers\.com\/job\/[\w-]+/i },
];

/** Mailing lists where the mail text itself is the ad. */
export const LISTS = [
  { id: "comp-neuro", label: "Comp-Neuro list", match: /comp-?neuro/i },
  { id: "connectionists", label: "Connectionists list", match: /connectionists/i },
];

const GENERIC_JOB = /\/(?:jobs?|careers?|vacanc(?:y|ies)|positions?|stellen(?:angebote)?|stilling(?:er)?|ledige|karriere|opportunit(?:y|ies)|openings?|recruit|apply)\b|[?&](?:job|jobid|vacancy|finnkode)=/i;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+|#39);/gi, (m, k) => ENTITIES[k.toLowerCase()] ?? m);
}
const clean = (s) => decodeEntities(String(s || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Anchors of an HTML body: [{ href, text }]. */
export function htmlLinks(html) {
  const out = [];
  const re = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || "")))) {
    const href = decodeEntities((m[1] ?? m[2] ?? m[3] ?? "").trim());
    if (/^https?:\/\//i.test(href)) out.push({ href, text: clean(m[4]) });
  }
  return out;
}

/** Bare links of a plain-text body, with the line before as their text: [{ href, text }]. */
export function textLinks(text) {
  const out = [];
  const lines = String(text || "").split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) {
      const href = m[0].replace(/[.,;:!?]+$/, "");
      const before = line.slice(0, m.index).replace(/[<(\[:\-–]+\s*$/, "").trim();
      const prev = (lines[i - 1] || "").trim();
      out.push({ href, text: clean(before.length >= 8 ? before : prev) });
    }
  });
  return out;
}

const header = (mail, name) => String(mail?.headers?.[name.toLowerCase()] ?? "");

/**
 * List administration, not an ad: welcome, subscribe/unsubscribe confirmations, password
 * and membership reminders, moderation notices. Mailman marks most with
 * X-List-Administrivia and sends them from <list>-request/-owner/-bounces or mailman@.
 */
const ADMIN_SUBJECT = /^\s*(?:(?:re|fwd?)\s*:\s*)?(?:\[[^\]]{1,40}\]\s*)?(?:welcome to\b|confirm\b|your (?:subscription|membership|message to)\b|subscription (?:confirmation|request|notice)|(?:un)?subscribe\b|you have been (?:un)?subscribed|.*\bmailing list memberships? reminder|.*\bpassword reminder|.*\bpost (?:to|awaits)\b.*\bmoderat|.*\bdigest options\b)/i;
const ADMIN_FROM = /(?:-(?:request|owner|bounces|admin|confirm)@|^\s*(?:.*<)?mailman(?:-owner)?@|listserv@|majordomo@|sympa@)/i;
export function isListAdmin(mail) {
  if (/^\s*yes\b/i.test(header(mail, "x-list-administrivia"))) return true;
  if (ADMIN_SUBJECT.test(String(mail?.subject || ""))) return true;
  const from = `${mail?.from || ""} ${header(mail, "sender")}`;
  return ADMIN_FROM.test(from) && !/\b(?:position|postdoc|phd|job|vacanc|hiring|opening|fellowship)/i.test(String(mail?.subject || ""));
}

/** Which known source or list a mail comes from: { kind: "source"|"list"|"unknown", def }. */
export function classify(mail) {
  const from = `${mail.from || ""} ${header(mail, "list-id")} ${header(mail, "sender")}`;
  const list = LISTS.find((l) => l.match.test(`${header(mail, "list-id")} ${header(mail, "list-post")} ${mail.subject || ""}`));
  if (list) return { kind: "list", def: list };
  const src = SOURCES.find((s) => s.from.test(from));
  if (src) return { kind: "source", def: src };
  return { kind: "unknown", def: null };
}

/** Title of a list post: the subject without list tags, Re:/Fwd: and leading "[Job]"-like tags. */
export function listTitle(subject) {
  return clean(String(subject || "").replace(/^\s*(?:(?:re|fwd?|aw|sv|vs)\s*:\s*|\[[^\]]{1,40}\]\s*)+/gi, ""));
}

const plausibleTitle = (t) => t && t.length >= 6 && t.length <= 200 && !/^(?:apply|read more|view(?: job)?|more|details|see (?:job|more)|click here|here|link|mehr|les mer|se annonsen|læs mere|https?:)/i.test(t) && !/^https?:\/\//i.test(t);

/**
 * Candidate postings in one mail.
 * @param {{ from?: string, subject?: string, html?: string, text?: string, headers?: Record<string,string> }} mail
 * @returns {{ kind: string, source: string, items: { url: string, title: string, company: string, needsResolve: boolean, adText?: string }[] }}
 */
export function extractJobs(mail) {
  const { kind, def } = classify(mail);
  // List administration is never queued as a job (it can hold the list password, too).
  if (isListAdmin(mail)) return { kind: "admin", source: def?.label ? `${def.label} (list admin)` : "list admin", items: [] };
  const links = [...htmlLinks(mail.html), ...textLinks(mail.text)].filter((l) => !NEVER.test(l.href) && !NEVER.test(l.text));
  if (kind === "list") {
    // The mail is the ad: one item, titled by the subject, pointing at the first
    // outside link (lab page / official posting) when there is one.
    const title = listTitle(mail.subject);
    const outside = links.find((l) => !def.match.test(l.href));
    return { kind, source: def.label, items: title ? [{ url: outside?.href || "", title, company: def.label, needsResolve: Boolean(outside), adText: String(mail.text || clean(mail.html)) }] : [] };
  }
  const seen = new Set();
  const items = [];
  for (const l of links) {
    const direct = def ? def.job.test(l.href) : GENERIC_JOB.test(l.href);
    // A tracking redirect hides the posting URL: keep it when its text looks like a title.
    const tracked = !direct && plausibleTitle(l.text) && !/\.(?:png|jpe?g|gif|svg)(?:\?|$)/i.test(l.href);
    if (!direct && !tracked) continue;
    if (!plausibleTitle(l.text)) continue;
    const key = l.href.replace(/[?#].*$/, "") + "|" + l.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ url: l.href, title: l.text, company: def?.label || "Job alert", needsResolve: !direct });
  }
  return { kind, source: def?.label || "unknown", items };
}

/** After resolving: is this final URL a posting of the mail's source (or a plausible job page)? */
export function isPostingUrl(url, sourceLabel) {
  if (!/^https?:\/\//i.test(url) || NEVER.test(url)) return false;
  const def = SOURCES.find((s) => s.label === sourceLabel);
  return def ? def.job.test(url) || GENERIC_JOB.test(url) : GENERIC_JOB.test(url);
}

/** Tracking parameters to drop from a final posting URL. */
export function stripTracking(url) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(?:utm_|mc_|mkt_|trk|ref(?:errer)?$|source$|campaign|_hs|fbclid|gclid|cid$|sc_)/i.test(k)) u.searchParams.delete(k);
    u.hash = "";
    return u.href;
  } catch { return url; }
}

/** All addresses a mail was delivered to (To, Cc, Delivered-To, X-Original-To, Envelope-To, ...), lowercased. */
export function recipients(mail) {
  const hay = ["to", "cc", "delivered-to", "x-original-to", "envelope-to", "x-delivered-to"].map((h) => header(mail, h)).join(" ") + " " + String(mail.to || "");
  return [...new Set((hay.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []))];
}

const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,\s]+/)).map((x) => x.trim().toLowerCase()).filter(Boolean);
/** Does one recipient address match an entry: a full address, or a plus-tag like "+lab1"? */
const matches = (addr, entry) => (entry.startsWith("+") ? addr.split("@")[0].endsWith(entry) || addr.includes(entry + "@") : addr === entry);

/**
 * Is this mail for this machine? `only` (MAIL_ONLY_TO): one or more full addresses or
 * plus-tags, any of which must be a recipient. `not` (MAIL_NOT_TO): addresses / tags of
 * other machines; a mail delivered to one of them, and to none of `only`, is left alone.
 */
export function addressedTo(mail, only, not = "") {
  const rcpt = recipients(mail);
  const o = list(only), n = list(not);
  const forMe = o.length ? rcpt.some((a) => o.some((e) => matches(a, e))) : true;
  const forOther = n.length ? rcpt.some((a) => n.some((e) => matches(a, e))) : false;
  if (o.length) return forMe;
  return !forOther;
}
