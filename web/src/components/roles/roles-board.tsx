"use client";

// Roles board (homelab addition): evaluated roles as Today-style cards with
// combinable filters; the sort (score by default) is kept whatever the filters are.
// Filter state lives in the URL (?q=&loc=&region=&cat=&min=&status=&sort=&dir=…), so a
// filtered view can be bookmarked. Status writes go through /api/status (set-status.mjs).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { CompanyLogo } from "@/components/company-logo";
import { scoreTone } from "@/lib/format";
import { WORK_MODES, filterAndSort } from "@/lib/roles-board.mjs";
import { statusWriteError } from "@/lib/home/status-result.mjs";

export type RoleItem = {
  n: string; date: string; company: string; role: string; score: string; status: string; notes: string;
  region: string; location: string; place: string; mode: string; highlights: string[]; archetype: string; categories: string[];
  decision: string; plus: string; minus: string; legitimacy: string; postingUrl: string;
  flags: { defence: boolean; tooSenior: boolean; triage: string }; hasReport: boolean;
};

const STATUSES = ["Evaluated", "Speculative", "Applied", "Responded", "Assessment", "Interview", "Offer", "Hired", "Rejected", "Discarded", "SKIP"];
const PAGE = 60;

type Tri = "any" | "only" | "hide";
type Filters = {
  q: string; loc: string; regions: string[]; modes: string[]; highlighted: "any" | "only"; cats: string[]; catMode: "any" | "all"; min: number;
  statuses: string[]; defence: Tri; tooSenior: Tri; triage: string[]; sort: "score" | "date" | "company"; dir: "asc" | "desc";
};
const DEFAULTS: Filters = { q: "", loc: "", regions: [], modes: [], highlighted: "any", cats: [], catMode: "any", min: 0, statuses: [], defence: "any", tooSenior: "any", triage: [], sort: "score", dir: "desc" };

function fromUrl(): Filters {
  if (typeof window === "undefined") return DEFAULTS;
  const p = new URLSearchParams(window.location.search);
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(",").filter(Boolean) : []);
  const tri = (k: string): Tri => (["only", "hide"].includes(p.get(k) ?? "") ? (p.get(k) as Tri) : "any");
  return {
    q: p.get("q") ?? "", loc: p.get("loc") ?? "", regions: list("region"), modes: list("mode"), highlighted: p.get("hl") === "only" ? "only" : "any", cats: list("cat"),
    catMode: p.get("catmode") === "all" ? "all" : "any", min: Number(p.get("min")) || 0, statuses: list("status"),
    defence: tri("defence"), tooSenior: tri("senior"), triage: list("triage"),
    sort: (["date", "company"].includes(p.get("sort") ?? "") ? p.get("sort") : "score") as Filters["sort"],
    dir: p.get("dir") === "asc" ? "asc" : "desc",
  };
}
function toUrl(f: Filters) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.loc) p.set("loc", f.loc);
  if (f.regions.length) p.set("region", f.regions.join(","));
  if (f.modes.length) p.set("mode", f.modes.join(","));
  if (f.highlighted === "only") p.set("hl", "only");
  if (f.cats.length) p.set("cat", f.cats.join(","));
  if (f.catMode === "all") p.set("catmode", "all");
  if (f.min) p.set("min", String(f.min));
  if (f.statuses.length) p.set("status", f.statuses.join(","));
  if (f.defence !== "any") p.set("defence", f.defence);
  if (f.tooSenior !== "any") p.set("senior", f.tooSenior);
  if (f.triage.length) p.set("triage", f.triage.join(","));
  if (f.sort !== "score") p.set("sort", f.sort);
  if (f.dir !== "desc") p.set("dir", f.dir);
  const s = p.toString();
  window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
}

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button type="button" title={title} onClick={onClick}
      className={cn("rounded-full border px-2.5 py-1 text-xs transition", on ? "border-brand/50 bg-brand-soft text-brand-text" : "border-border text-muted hover:text-foreground")}>
      {children}
    </button>
  );
}
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

type Category = { id: string; label: string; pattern: string };

export function RolesBoard({ items: initial, categories, regions, hasHighlights, configError }: { items: RoleItem[]; categories: Category[]; regions: string[]; hasHighlights?: boolean; configError?: string }) {
  const catLabel = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.label])), [categories]);
  const [items, setItems] = useState(initial);
  const [f, setF] = useState<Filters>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { setF(fromUrl()); setReady(true); }, []);
  useEffect(() => { if (ready) toUrl(f); setShown(PAGE); }, [f, ready]);
  const set = (patch: Partial<Filters>) => setF((old) => ({ ...old, ...patch }));

  const result = useMemo(() => filterAndSort(items, f) as RoleItem[], [items, f]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items) { for (const k of it.categories) c[k] = (c[k] ?? 0) + 1; if (!it.categories.length) c.none = (c.none ?? 0) + 1; }
    return c;
  }, [items]);
  const regionCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items) c[it.region || "—"] = (c[it.region || "—"] ?? 0) + 1;
    return c;
  }, [items]);
  const modeCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items) c[it.mode || "mode unknown"] = (c[it.mode || "mode unknown"] ?? 0) + 1;
    return c;
  }, [items]);
  const hlCount = useMemo(() => items.filter((it) => it.highlights.length).length, [items]);
  const active = JSON.stringify({ ...f, sort: "score", dir: "desc" }) !== JSON.stringify({ ...DEFAULTS });

  const onStatus = (n: string, status: string) => setItems((old) => old.map((it) => (it.n === n ? { ...it, status } : it)));

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 max-sm:pb-24">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted"><span className="text-faint">//</span> roles</p>
          <h1 className="mt-1 text-2xl font-semibold text-foreground">All evaluated roles</h1>
          <p className="mt-1 text-sm text-muted"><span className="tabular-nums text-foreground">{result.length}</span> of <span className="tabular-nums">{items.length}</span> shown</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <label className="text-muted" htmlFor="roles-sort">Sort</label>
          <select id="roles-sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as Filters["sort"] })} className="rounded-md border border-border bg-surface px-2 py-1">
            <option value="score">Score</option><option value="date">Date evaluated</option><option value="company">Company</option>
          </select>
          <button type="button" onClick={() => set({ dir: f.dir === "desc" ? "asc" : "desc" })} className="rounded-md border border-border px-2 py-1 text-muted hover:text-foreground">
            {f.dir === "desc" ? "↓ high first" : "↑ low first"}
          </button>
        </div>
      </header>

      <section className="mb-6 space-y-3 rounded-2xl border border-border bg-surface/40 p-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_16rem_8rem]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-faint" />
            <input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search company, role, notes, archetype, pros/cons…"
              className="w-full rounded-md border border-border bg-surface py-2 pl-8 pr-2 text-sm" />
          </label>
          <input value={f.loc} onChange={(e) => set({ loc: e.target.value })} placeholder="Location / city (e.g. Tromsø, Munich)"
            className="w-full rounded-md border border-border bg-surface px-2 py-2 text-sm" />
          <label className="flex items-center gap-2 text-sm text-muted">Min
            <select value={f.min} onChange={(e) => set({ min: Number(e.target.value) })} className="flex-1 rounded-md border border-border bg-surface px-2 py-2">
              {[0, 2.5, 3, 3.5, 4, 4.5].map((m) => <option key={m} value={m}>{m ? `${m}+` : "any"}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-faint">Category</span>
          {configError && <span className="text-xs text-red-500">{configError}</span>}
          {!categories.length && !configError && <span className="text-xs text-faint">No categories set: copy config/roles-board.example.json to config/roles-board.json.</span>}
          {categories.map((c) => <Chip key={c.id} on={f.cats.includes(c.id)} onClick={() => set({ cats: toggle(f.cats, c.id) })}>{c.label} <span className="tabular-nums text-faint">{counts[c.id] ?? 0}</span></Chip>)}
          <Chip on={f.cats.includes("none")} onClick={() => set({ cats: toggle(f.cats, "none") })} title="Reports with no archetype line">none <span className="tabular-nums text-faint">{counts.none ?? 0}</span></Chip>
          {f.cats.length > 1 && (
            <button type="button" onClick={() => set({ catMode: f.catMode === "any" ? "all" : "any" })} className="ml-1 text-xs text-brand-text hover:underline">
              match {f.catMode === "any" ? "any" : "all"} of these
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-faint">Region</span>
          {[...regions, "—"].map((r) => <Chip key={r} on={f.regions.includes(r)} onClick={() => set({ regions: toggle(f.regions, r) })}>{r === "—" ? "no tag" : r} <span className="tabular-nums text-faint">{regionCounts[r] ?? 0}</span></Chip>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-faint">Work mode</span>
          {WORK_MODES.map((m: string) => <Chip key={m} on={f.modes.includes(m)} onClick={() => set({ modes: toggle(f.modes, m) })}>{m} <span className="tabular-nums text-faint">{modeCounts[m] ?? 0}</span></Chip>)}
          {hasHighlights && <Chip on={f.highlighted === "only"} onClick={() => set({ highlighted: f.highlighted === "only" ? "any" : "only" })} title="Only roles in one of your highlight places">★ highlight places only <span className="tabular-nums text-faint">{hlCount}</span></Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-faint">Status</span>
          {STATUSES.map((s) => <Chip key={s} on={f.statuses.includes(s)} onClick={() => set({ statuses: toggle(f.statuses, s) })}>{s}</Chip>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-faint">Flags</span>
          <Chip on={f.defence !== "any"} onClick={() => set({ defence: f.defence === "any" ? "hide" : f.defence === "hide" ? "only" : "any" })}>Defence: {f.defence}</Chip>
          <Chip on={f.tooSenior !== "any"} onClick={() => set({ tooSenior: f.tooSenior === "any" ? "hide" : f.tooSenior === "hide" ? "only" : "any" })}>Too senior: {f.tooSenior}</Chip>
          {["worth", "maybe", "—"].map((t) => <Chip key={t} on={f.triage.includes(t)} onClick={() => set({ triage: toggle(f.triage, t) })}>triage {t === "—" ? "untagged" : t}</Chip>)}
          {active && <button type="button" onClick={() => setF({ ...DEFAULTS, sort: f.sort, dir: f.dir })} className="ml-auto inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><X className="size-3.5" /> Clear filters</button>}
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {result.slice(0, shown).map((it) => <RoleCard key={it.n} it={it} catLabel={catLabel} onStatus={onStatus} />)}
      </div>
      {result.length > shown && (
        <div className="mt-6 text-center">
          <button type="button" onClick={() => setShown((s) => s + PAGE * 2)} className="rounded-full border border-border px-5 py-2 text-sm text-muted hover:text-foreground">
            Show more ({result.length - shown} left)
          </button>
        </div>
      )}
      {result.length === 0 && <p className="mt-10 text-center text-sm text-muted">No role matches these filters.</p>}
    </div>
  );
}

function RoleCard({ it, catLabel, onStatus }: { it: RoleItem; catLabel: Record<string, string>; onStatus: (n: string, s: string) => void }) {
  const tone = scoreTone(it.score);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = async (status: string) => {
    if (status === it.status) return;
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n: it.n, status }) });
      const j = await r.json().catch(() => null);
      const failure = statusWriteError(r.ok, j, status);
      if (failure) setError(failure); else onStatus(it.n, status);
    } catch { setError("Network error"); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface/40 p-3.5 transition hover:border-brand/30">
      <div className="flex items-start gap-2.5">
        <CompanyLogo name={it.company} size={24} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{it.company}</p>
          <p className="line-clamp-2 text-[13px] text-muted">{it.role}</p>
        </div>
        {it.score && (
          <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
            tone === "good" ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400" : tone === "warn" ? "bg-amber-500/10 text-amber-800 dark:text-amber-400" : "bg-surface-hover text-muted")}>
            {it.score}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1 text-[11px]">
        {it.highlights.map((h) => <span key={h} className="rounded bg-amber-400/20 px-1.5 py-0.5 font-medium text-amber-900 dark:text-amber-300">★ {h}</span>)}
        <span className="max-w-full truncate rounded bg-surface-hover px-1.5 py-0.5 text-foreground/80" title={it.place || "place not stated"}>{it.place || "place not stated"}</span>
        <span className={cn("rounded px-1.5 py-0.5", it.mode === "mode unknown" ? "border border-dashed border-border text-faint" : "bg-violet-500/10 text-violet-700 dark:text-violet-300")}>{it.mode}</span>
        {it.region && <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-sky-700 dark:text-sky-400">{it.region}</span>}
        {it.categories.map((c) => <span key={c} className="rounded bg-brand-soft px-1.5 py-0.5 text-brand-text">{catLabel[c] ?? c}</span>)}
        {it.flags.defence && <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-red-700 dark:text-red-400">DEFENCE</span>}
        {it.flags.tooSenior && <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-800 dark:text-amber-400">too senior</span>}
        {it.flags.triage && <span className="rounded bg-surface-hover px-1.5 py-0.5 text-muted">triage {it.flags.triage}</span>}
      </div>
      {it.location && <p className="line-clamp-2 text-xs text-muted" title={it.location}>{it.location}</p>}
      {(it.decision || it.plus || it.minus) && (
        <div className="space-y-0.5 text-xs leading-snug">
          {it.decision && <p className="font-medium text-foreground/80">{it.decision}</p>}
          {it.plus && <p className="line-clamp-2 text-muted"><span className="text-emerald-800 dark:text-emerald-400">+</span> {it.plus}</p>}
          {it.minus && <p className="line-clamp-2 text-muted"><span className="text-red-700 dark:text-red-400">−</span> {it.minus}</p>}
        </div>
      )}
      <div className="mt-auto flex items-center gap-2 pt-1">
        <Link href={`/pipeline/${it.n}`} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-brand-soft px-2.5 py-1.5 text-xs font-medium text-brand-text transition hover:bg-brand/15">
          <FileText className="size-3.5" /> Report
        </Link>
        {it.postingUrl && (
          <a href={it.postingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted hover:text-foreground">
            <ExternalLink className="size-3.5" /> Posting
          </a>
        )}
        <select aria-label="Status" value={it.status} disabled={busy} onChange={(e) => void change(e.target.value)}
          className="rounded-md border border-border bg-surface px-1.5 py-1.5 text-xs text-muted">
          {(STATUSES.includes(it.status) ? STATUSES : [it.status, ...STATUSES]).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {busy && <Loader2 className="size-3.5 animate-spin text-muted" />}
      </div>
      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      <p className="text-[11px] tabular-nums text-faint">#{it.n} · {it.date}</p>
    </div>
  );
}
