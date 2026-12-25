#!/usr/bin/env node
// Job-alert mail reader (homelab). Logs in to a dedicated mailbox over IMAP, reads
// UNSEEN mails, pulls job postings out of alert mails (EURAXESS, Nature Careers,
// AcademicPositions, FINN, SINTEF, Jobindex, WILDLABS, ...) and mailing-list ads
// (Comp-Neuro, Connectionists: the mail text is the ad), and adds them to
// data/pipeline.md Pending like scanned jobs, so the nightly Haiku triage and
// Sonnet evaluation handle them.
//
//   node homelab/mail/mail-alerts.mjs [--dry-run] [--max N] [--login-test]
//
// Settings: local/mail-alerts.env (git-ignored, mode 600), see mail-alerts.env.example.
// No env file → exits 0 silently. The password is never printed or logged.
//
// Safety: mail content is untrusted data. Only links and text are extracted; nothing
// in a mail is followed as an instruction. Unsubscribe / confirm / settings links are
// never resolved. Tracking redirects of job links are resolved with HEAD/GET requests
// that do not read the page body and refuse private addresses. Processed mails are
// marked \Seen; nothing is deleted, moved or sent.
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractJobs, isPostingUrl, stripTracking, addressedTo, NEVER } from "./extract.mjs";
import { localToday } from "../../lib/local-today.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CODE = join(HERE, "..", "..");
const ROOT = process.env.CAREER_OPS_ROOT || CODE; // data root
const ENV = join(ROOT, "local", "mail-alerts.env");
const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const LOGIN_TEST = args.includes("--login-test"); // log in, open the folder read-only, log out; prints OK or the error
const MAX = args.includes("--max") ? Number(args[args.indexOf("--max") + 1]) || 200 : 200;
const log = (m) => console.log(`[mail-alerts ${new Date().toISOString()}] ${m}`);

if (!existsSync(ENV)) process.exit(0);
const mode = statSync(ENV).mode & 0o777;
if (mode & 0o077) { log(`refusing: ${ENV.replace(ROOT + "/", "")} is readable by others (mode ${mode.toString(8)}); run chmod 600 on it`); process.exit(1); }
const env = Object.fromEntries(readFileSync(ENV, "utf8").split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
  .map((m) => [m[1], m[2].replace(/^(['"])(.*)\1$/, "$2")]));
const HOST = env.MAIL_IMAP_HOST, USER = env.MAIL_IMAP_USER, PASS = env.MAIL_IMAP_PASS;
if (!HOST || !USER) { log("MAIL_IMAP_HOST and MAIL_IMAP_USER must be set"); process.exit(1); }
if (!PASS) { log("idle: MAIL_IMAP_PASS is empty in local/mail-alerts.env (set it with local/set-mail-password.sh)"); process.exit(0); }
const PORT = Number(env.MAIL_IMAP_PORT || 993);
const FOLDER = env.MAIL_IMAP_FOLDER || "INBOX";
const ONLY_TO = env.MAIL_ONLY_TO || "";
const NOT_TO = env.MAIL_NOT_TO || "";
// Shared mode: several machines read the SAME mails (each triages them against its own
// profile). Nothing is marked seen; each machine remembers what it processed in its own
// data/mail-alerts-state.json and reads the last MAIL_SHARED_DAYS days (default 14).
const SHARED = env.MAIL_SHARED === "1";
const SHARED_DAYS = Number(env.MAIL_SHARED_DAYS || 14);

// ---------- redirect resolution (no body read, no private addresses) ----------
const { isBlockedAddress } = await import(join(CODE, "providers", "_ip-guard.mjs"));
async function safeHost(url) {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, "");
    const addrs = await lookup(h, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isBlockedAddress(a.address));
  } catch { return false; }
}
async function resolveRedirects(url) {
  let cur = url;
  for (let hop = 0; hop < 6; hop++) {
    if (NEVER.test(cur) || !(await safeHost(cur))) return "";
    let res;
    for (const method of ["HEAD", "GET"]) {
      try {
        res = await fetch(cur, { method, redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "user-agent": "career-ops mail-alerts" } });
        res.body?.cancel?.().catch(() => {});
        if (method === "HEAD" && (res.status === 405 || res.status === 403 || res.status === 400)) continue;
        break;
      } catch { res = null; }
    }
    if (!res) return "";
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) { cur = new URL(loc, cur).href; continue; }
    // Some trackers bounce with a meta refresh / JS page; those stay unresolved.
    return res.status < 400 ? cur : "";
  }
  return "";
}

// ---------- state: processed message ids (a second guard next to \Seen) ----------
const STATE = join(ROOT, "data", "mail-alerts-state.json");
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { done: {} };
const idOf = (msg, parsed) => parsed.messageId || `uid-${msg.uid}-${createHash("sha1").update(String(parsed.subject || "") + String(parsed.date || "")).digest("hex").slice(0, 12)}`;

// ---------- main ----------
const { ImapFlow } = await import("imapflow");
const { simpleParser } = await import("mailparser");
const scan = await import(join(CODE, "scan.mjs"));
const { withPipelineLock } = await import(join(CODE, "pipeline-lock.mjs"));

const client = new ImapFlow({ host: HOST, port: PORT, secure: PORT === 993 || env.MAIL_IMAP_TLS === "1", auth: { user: USER, pass: PASS }, logger: false });
client.on("error", () => {});
try { await client.connect(); } catch (e) { log(`login failed: ${String(e?.responseText || e?.message || e).replace(PASS, "***").slice(0, 200)}`); process.exit(1); }
if (LOGIN_TEST) {
  try { await client.mailboxOpen(FOLDER, { readOnly: true }); console.log("OK"); } catch (e) { console.log(`ERROR: ${String(e?.responseText || e?.message || e).replace(PASS, "***").slice(0, 200)}`); }
  await client.logout().catch(() => {}); process.exit(0);
}

const offers = [], listAds = [], seenUids = [];
let mails = 0, skippedOther = 0;
const lock = await client.getMailboxLock(FOLDER);
try {
  const uids = (await client.search(SHARED ? { since: new Date(Date.now() - SHARED_DAYS * 864e5) } : { seen: false }, { uid: true })) || [];
  for (const uid of uids.slice(0, MAX)) {
    const msg = await client.fetchOne(String(uid), { source: true, uid: true }, { uid: true });
    if (!msg?.source) continue;
    const parsed = await simpleParser(msg.source);
    const headers = {};
    for (const [k, v] of parsed.headers) headers[k] = typeof v === "string" ? v : v?.text || v?.value?.map?.((x) => x.address || x).join(", ") || JSON.stringify(v);
    const mail = { from: parsed.from?.text || "", to: [parsed.to?.text, parsed.cc?.text].filter(Boolean).join(", "), subject: parsed.subject || "", html: parsed.html || "", text: parsed.text || "", headers };
    if (!addressedTo(mail, ONLY_TO, NOT_TO)) { skippedOther++; continue; } // for another machine: leave unseen
    mails++;
    const mid = idOf(msg, parsed);
    if (state.done[mid]) { if (!SHARED) seenUids.push(uid); continue; }
    const { kind, source, items } = extractJobs(mail);
    for (const it of items) {
      if (kind === "list") {
        listAds.push({ ...it, mid, date: parsed.date });
        continue;
      }
      const final = it.needsResolve ? await resolveRedirects(it.url) : it.url;
      if (!final || !isPostingUrl(final, source)) continue;
      offers.push({ url: stripTracking(final), title: it.title, company: it.company, location: "", source: `mail-alerts:${source}` });
    }
    log(`mail "${String(mail.subject).slice(0, 80)}" (${source}): ${items.length} candidate(s)`);
    if (!SHARED) seenUids.push(uid);
    state.done[mid] = localToday();
  }

  // dedup inside this run
  // dedup inside this run and against data/scan-history.tsv + data/pipeline.md
  const known = new Set();
  const hist = join(ROOT, "data", "scan-history.tsv");
  if (existsSync(hist)) for (const l of readFileSync(hist, "utf8").split("\n")) { const u = l.split("\t")[0]; if (u) known.add(u.replace(/\/$/, "")); }
  const pipeText = existsSync(join(ROOT, "data", "pipeline.md")) ? readFileSync(join(ROOT, "data", "pipeline.md"), "utf8") : "";
  const byUrl = new Map(offers.filter((o) => !known.has(o.url.replace(/\/$/, "")) && !pipeText.includes(o.url)).map((o) => [o.url, o]));
  const fresh = [...byUrl.values()];
  let added = 0, addedAds = 0;
  if (!DRY) {
    added = fresh.length ? await scan.appendToPipeline(fresh) : 0;
    if (added) await scan.appendToScanHistory(fresh, localToday(), "added");
    // List ads: the mail text is the JD, saved under jds/ and queued as local:jds/<file>.md.
    if (listAds.length) {
      mkdirSync(join(ROOT, "jds"), { recursive: true });
      const pipe = join(ROOT, "data", "pipeline.md");
      addedAds = await withPipelineLock(pipe, async () => {
        let text = readFileSync(pipe, "utf8");
        const rows = [];
        for (const ad of listAds) {
          const h = createHash("sha1").update(ad.mid).digest("hex").slice(0, 12);
          const file = `jds/mail-${h}.md`;
          if (text.includes(`local:${file}`)) continue;
          const safeTitle = ad.title.replace(/[|\n\r]/g, " ").slice(0, 160);
          writeFileSync(join(ROOT, file), `# ${safeTitle}\n\nSource: ${ad.company} (mailing list post, ${ad.date ? new Date(ad.date).toISOString().slice(0, 10) : "date unknown"})${ad.url ? `\nLink in the post: ${ad.url}` : ""}\n\n${ad.adText.slice(0, 40000)}\n`);
          rows.push(`- [ ] local:${file} | ${ad.company} | ${safeTitle}`);
        }
        if (!rows.length) return 0;
        const i = text.search(/^## Pending.*$/m);
        if (i < 0) return 0;
        const end = text.indexOf("\n", i);
        text = text.slice(0, end + 1) + rows.join("\n") + "\n" + text.slice(end + 1);
        writeFileSync(pipe, text);
        return rows.length;
      });
    }
    if (seenUids.length) await client.messageFlagsAdd(seenUids.map(String).join(","), ["\\Seen"], { uid: true });
    writeFileSync(STATE, JSON.stringify(state, null, 1));
  }
  log(`${mails} mail(s) read${skippedOther ? `, ${skippedOther} for another address left unseen` : ""}; postings found ${fresh.length}, added ${DRY ? "(dry run) 0" : added}; list ads ${listAds.length}, added ${DRY ? "(dry run) 0" : addedAds}`);
  if (DRY) for (const o of fresh) log(`  would add: ${o.company} | ${o.title} | ${o.url}`);
  if (DRY) for (const a of listAds) log(`  would add list ad: ${a.company} | ${a.title}`);
} finally {
  lock.release();
  await client.logout().catch(() => {});
}
