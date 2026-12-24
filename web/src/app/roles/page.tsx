import { readApplications, requestReportReader } from "@/lib/career-ops";
import { cardReason } from "@/lib/machine-summary.mjs";
import { archetypeText, categoriesFor, flagsFor, headerField, regionTag } from "@/lib/roles-board.mjs";
import { RolesBoard, type RoleItem } from "@/components/roles/roles-board";
import { readRolesConfig } from "@/lib/roles-config";

export const dynamic = "force-dynamic"; // always read fresh local files

// Roles board (homelab addition): every evaluated role as a card, filterable
// and sorted by score. Reads only; status changes go through /api/status like everywhere.
export default async function RolesPage() {
  const applications = readApplications();
  const readReport = requestReportReader();
  const config = readRolesConfig();
  const items: RoleItem[] = applications.map((app) => {
    const content = readReport(app)?.content ?? "";
    const reason = content ? cardReason(content) : null;
    const archetype = archetypeText(content);
    const region = regionTag(app.notes, config.regions);
    return {
      n: app.n,
      date: app.date,
      company: app.company,
      role: app.role,
      score: app.score,
      status: app.status,
      notes: app.notes,
      region,
      location: headerField(content, "Region") || app.location || "",
      archetype,
      categories: categoriesFor(archetype, config.categories),
      decision: reason?.decision ?? "",
      plus: reason?.plus ?? "",
      minus: reason?.minus ?? "",
      legitimacy: headerField(content, "Legitimacy"),
      postingUrl: headerField(content, "URL").replace(/^<|>$/g, ""),
      flags: flagsFor(app.notes),
      hasReport: Boolean(content),
    };
  });
  return <RolesBoard items={items} categories={config.categories} regions={config.regions} configError={config.error} />;
}
