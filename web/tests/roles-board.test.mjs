import { test } from "node:test";
import assert from "node:assert/strict";
import { categoriesFor, regionTag, flagsFor, filterAndSort, archetypeText, normalizeConfig, DEFAULT_REGIONS } from "../src/lib/roles-board.mjs";

const cfg = normalizeConfig({
  categories: [
    { id: "fde", label: "Forward Deployed", pattern: "forward[- ]?deployed|\\bfde\\b" },
    { id: "automation", label: "Automation", pattern: "automation|agent" },
    { id: "postdoc", label: "Postdoc", pattern: "post-?doc" },
    { id: "broken", label: "Bad", pattern: "(" },
  ],
  regions: ["Berlin", "Remote", "Europe"],
});

test("config: bad patterns dropped, defaults when missing", () => {
  assert.deepEqual(cfg.categories.map((c) => c.id), ["fde", "automation", "postdoc"]);
  assert.deepEqual(normalizeConfig(null), { categories: [], regions: DEFAULT_REGIONS });
});
test("categories from archetype text, several allowed", () => {
  assert.deepEqual(categoriesFor("AI Forward Deployed Engineer; secondary: AI Automation / Agent Engineering", cfg.categories), ["fde", "automation"]);
  assert.deepEqual(categoriesFor("Postdoc, any computational topic", cfg.categories), ["postdoc"]);
  assert.deepEqual(categoriesFor("", cfg.categories), []);
  assert.deepEqual(categoriesFor("Postdoc"), []);
});
test("archetype from header or table row", () => {
  assert.equal(archetypeText("x\n**Archetype:** Research Engineer / R&D\n"), "Research Engineer / R&D");
  assert.equal(archetypeText("| Detected archetype | Postdoc |\n"), "Postdoc");
});
test("region and flags from notes", () => {
  assert.equal(regionTag("[Berlin] [triage: maybe] [DEFENCE] too senior", cfg.regions), "Berlin");
  assert.equal(regionTag("[triage: worth] [remote] x", cfg.regions), "Remote");
  assert.equal(regionTag("[Berlin] x"), "");
  assert.deepEqual(flagsFor("[Berlin] [triage: maybe] [DEFENCE] too senior"), { defence: true, tooSenior: true, triage: "maybe" });
});
test("filter keeps score sort", () => {
  const mk = (n, score, cats, region) => ({ n, date: "2026-12-1" + n, company: "C" + n, role: "R", score, status: "Evaluated", notes: "", region, location: "", archetype: "", categories: cats, plus: "", minus: "", flags: { defence: false, tooSenior: false, triage: "" } });
  const items = [mk(1, "3.1/5", ["fde"], "Berlin"), mk(2, "4.2/5", ["fde"], "Europe"), mk(3, "3.9/5", ["postdoc"], "Berlin"), mk(4, "4.5/5", ["fde", "postdoc"], "Berlin")];
  assert.deepEqual(filterAndSort(items, { cats: ["fde"] }).map((i) => i.n), [4, 2, 1]);
  assert.deepEqual(filterAndSort(items, { cats: ["fde", "postdoc"], catMode: "all" }).map((i) => i.n), [4]);
  assert.deepEqual(filterAndSort(items, { regions: ["Berlin"], min: 3.5 }).map((i) => i.n), [4, 3]);
});
