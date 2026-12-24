import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { normalizeConfig } from "@/lib/roles-board.mjs";

export type RolesCategory = { id: string; label: string; pattern: string };
export type RolesHighlight = { label: string; pattern: string };
export type RolesConfig = { categories: RolesCategory[]; regions: string[]; highlights: RolesHighlight[]; error?: string };

/**
 * Per-install Roles board settings from {data root}/config/roles-board.json
 * (git-ignored). Missing file → no categories and the default region tags.
 */
export function readRolesConfig(): RolesConfig {
  const file = path.join(careerOpsRoot(), "config", "roles-board.json");
  if (!fs.existsSync(file)) return normalizeConfig(null);
  try {
    return normalizeConfig(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return { ...normalizeConfig(null), error: "config/roles-board.json could not be read; using defaults." };
  }
}

/** Posted location per URL from data/scan-history.tsv (what the scanner saw), for older reports. */
export function readPostedLocations(): Map<string, string> {
  const file = path.join(careerOpsRoot(), "data", "scan-history.tsv");
  const out = new Map<string, string>();
  if (!fs.existsSync(file)) return out;
  try {
    const [head, ...rows] = fs.readFileSync(file, "utf8").split("\n");
    const cols = head.split("\t"); const iu = cols.indexOf("url"), il = cols.indexOf("location");
    if (iu < 0 || il < 0) return out;
    for (const r of rows) { const c = r.split("\t"); if (c[iu] && c[il] && !out.has(c[iu])) out.set(c[iu], c[il].trim()); }
  } catch { /* unreadable: no fallback */ }
  return out;
}
