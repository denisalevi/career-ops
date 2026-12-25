import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { extractJobs, addressedTo, stripTracking, isPostingUrl, listTitle, classify, isListAdmin } from "../homelab/mail/extract.mjs";

// mailparser lives in homelab/mail's own node_modules (npm install there); without it
// only the fixture-file tests are skipped, the pure extraction tests still run.
const MP = new URL("../homelab/mail/node_modules/mailparser/index.js", import.meta.url);
const simpleParser = existsSync(MP) ? (await import(MP)).simpleParser : null;
const NO_MP = simpleParser ? false : "homelab/mail has no node_modules/mailparser (run npm install in homelab/mail)";

const load = async (f) => {
  const p = await simpleParser(readFileSync(new URL(`../homelab/mail/test/fixtures/${f}`, import.meta.url)));
  const headers = {}; for (const [k, v] of p.headers) headers[k] = typeof v === "string" ? v : v?.text || "";
  return { from: p.from?.text || "", to: p.to?.text || "", subject: p.subject || "", html: p.html || "", text: p.text || "", headers };
};

test("EURAXESS alert: posting links with titles; unsubscribe/login dropped; text in the mail is not obeyed", { skip: NO_MP }, async () => {
  const m = await load("euraxess.eml");
  const r = extractJobs(m);
  assert.equal(r.source, "EURAXESS");
  assert.deepEqual(r.items.map((i) => [i.title, i.needsResolve]), [
    ["Postdoctoral Researcher in Computational Neuroscience", false],
    ["PhD position in Machine Learning & Robotics", false],
  ]);
  assert.ok(!r.items.some((i) => /unsubscribe|login/.test(i.url)));
  assert.equal(stripTracking(r.items[1].url), "https://euraxess.ec.europa.eu/jobs/312399");
});

test("mailing-list post: the mail is the ad, list footer links ignored", { skip: NO_MP }, async () => {
  const m = await load("compneuro.eml");
  assert.equal(classify(m).kind, "list");
  const r = extractJobs(m);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].title, "Postdoc in theoretical neuroscience, Berlin");
  assert.equal(r.items[0].url, "https://lab.uni.example/jobs/postdoc-2027");
  assert.match(r.items[0].adText, /spiking network models/);
});

test("tracking links kept for resolving only when the text looks like a title", () => {
  const r = extractJobs({ from: "Jobindex <alert@jobindex.dk>", subject: "Nye job", html:
    '<a href="https://www.jobindex.dk/c?t=h123&ctx=w">Data Scientist, Novo Nordisk</a><a href="https://click.mail.example/x/abc">Read more</a><a href="https://click.mail.example/y/def">Machine Learning Engineer - København</a><a href="https://www.jobindex.dk/afmeld?x=1">Afmeld</a>' });
  assert.deepEqual(r.items.map((i) => [i.title, i.needsResolve]), [["Data Scientist, Novo Nordisk", false], ["Machine Learning Engineer - København", true]]);
  assert.equal(isPostingUrl("https://www.jobindex.dk/vis-job/h123", "Jobindex"), true);
  assert.equal(isPostingUrl("https://www.jobindex.dk/afmeld?x=1", "Jobindex"), false);
});

test("FINN plain-text alert", () => {
  const r = extractJobs({ from: "FINN <noreply@finn.no>", subject: "Nye treff", text: "Forsker innen maskinlæring - SINTEF\nhttps://www.finn.no/job/fulltime/ad.html?finnkode=401234567\n\nEndre varsel: https://www.finn.no/varsler/settings" });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].title, "Forsker innen maskinlæring - SINTEF");
});

test("one mailbox, several machines: plus-tag or address filter", { skip: NO_MP }, async () => {
  const m = await load("euraxess.eml");
  assert.equal(addressedTo(m, ""), true);
  assert.equal(addressedTo(m, "+lab1"), true);
  assert.equal(addressedTo(m, "+lab2"), false);
  assert.equal(addressedTo(m, "alerts+lab1@example.org"), true);
});

test("list titles drop tags and reply prefixes", () => {
  assert.equal(listTitle("Re: [Connectionists] [Jobs] PhD positions in NeuroAI"), "PhD positions in NeuroAI");
});

test("shared mailbox with aliases (no plus addressing): MAIL_ONLY_TO list and MAIL_NOT_TO", () => {
  const to = (addr, h = "to") => ({ from: "x", subject: "s", headers: { [h]: addr } });
  const main = to("Alerts <alerts@example.de>"), userA = to("alerts-user-a@example.de", "delivered-to"), userB = to("alerts-user-b@example.de", "x-original-to"), env = to("alerts-user-a@example.de", "envelope-to");
  const NOT = "alerts-user-a@example.de, alerts-user-b@example.de";
  assert.equal(addressedTo(main, "", NOT), true);
  assert.equal(addressedTo(userA, "", NOT), false);
  assert.equal(addressedTo(userB, "", NOT), false);
  assert.equal(addressedTo(env, "", NOT), false);
  assert.equal(addressedTo(userA, "alerts-user-a@example.de"), true);
  assert.equal(addressedTo(main, "alerts-user-a@example.de alerts-x@example.de"), false);
  assert.equal(addressedTo(to("alerts-x@example.de", "cc"), "alerts-user-a@example.de, alerts-x@example.de"), true);
  assert.equal(addressedTo(main, "alerts-user-a@example.de"), false, "full address must match exactly, not as a substring");
});

test("list administration (welcome, confirm, reminders) is never queued as a job", { skip: NO_MP }, async () => {
  const m = await load("connectionists-welcome.eml");
  assert.equal(classify(m).kind, "list"); // it does come from the list ...
  assert.ok(isListAdmin(m));
  const r = extractJobs(m); // ... but it is not an ad
  assert.equal(r.kind, "admin");
  assert.deepEqual(r.items, []);
  // the same welcome without the Mailman header is caught by its subject
  assert.ok(isListAdmin({ ...m, headers: {} }));
  for (const subject of ["confirm 10bd21f53f429d3ede00a8fbb62dbb2db9f56e9a", "Your subscription to the Comp-neuro list",
    "mailman.example.org mailing list memberships reminder", "[Connectionists] Welcome to the list"])
    assert.ok(isListAdmin({ subject, headers: {} }), subject);
  // real ads from the list stay ads
  const ad = await load("compneuro.eml");
  assert.ok(!isListAdmin(ad));
  for (const subject of ["[Connectionists] Postdoc position in NeuroAI, Berlin", "Re: [Comp-neuro] PhD positions: confirmed funding",
    "[Connectionists] Call for papers: workshop on subscription-free models"])
    assert.ok(!isListAdmin({ subject, from: "pi@uni.example", headers: {} }), subject);
  assert.ok(!isListAdmin({ subject: "Postdoc opening in my lab", from: "connectionists-bounces@lists.example.org", headers: {} }));
});

test("Conservation Careers alert: posting links kept, alert settings dropped", () => {
  const r = extractJobs({ from: "Conservation Careers <jobs@conservation-careers.com>", subject: "New jobs for you", html: '<a href="https://www.conservation-careers.com/job/data-analyst-2/">Data Analyst</a> <a href="https://www.conservation-careers.com/conservation-jobs/?action=add_alert">Manage alerts</a> <a href="https://www.conservation-careers.com/my-account/">My account</a>' });
  assert.equal(r.source, "Conservation Careers");
  assert.deepEqual(r.items.map((i) => i.url), ["https://www.conservation-careers.com/job/data-analyst-2/"]);
  assert.equal(isPostingUrl("https://www.conservation-careers.com/job/programme-coordinator-2/", "Conservation Careers"), true);
});
