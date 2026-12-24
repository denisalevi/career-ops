import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { normalizeConfig } from "@/lib/roles-board.mjs";

export type RolesCategory = { id: string; label: string; pattern: string };
export type RolesConfig = { categories: RolesCategory[]; regions: string[]; error?: string };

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
