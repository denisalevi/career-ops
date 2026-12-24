import { readApplications, requestReportReader } from "@/lib/career-ops";
import { cardReason } from "@/lib/machine-summary.mjs";
import { archetypeText, categoriesFor, flagsFor, headerField, highlightsFor, placeAndMode, regionTag } from "@/lib/roles-board.mjs";
import { RolesBoard, type RoleItem } from "@/components/roles/roles-board";
import { readPostedLocations, readRolesConfig } from "@/lib/roles-config";

export const dynamic = "force-dynamic"; // always read fresh local files

// Roles board (homelab addition): every evaluated role as a card, filterable
// and sorted by score. Reads only; status changes go through /api/status like everywhere.
export default async function RolesPage() {
  const applications = readApplications();
  const readReport = requestReportReader();
  const config = readRolesConfig();
  const posted = readPostedLocations();
  const items: RoleItem[] = applications.map((app) => {
    const content = readReport(app)?.content ?? "";
    const reason = content ? cardReason(content) : null;
    const archetype = archetypeText(content);
    const region = regionTag(app.notes, config.regions);
    const location = headerField(content, "Region") || app.location || "";
    const url = headerField(content, "URL").replace(/^<|>$/g, "");
    const pm = placeAndMode(content, app.location || posted.get(url) || "", region);
    return {
      n: app.n,
      date: app.date,
      company: app.company,
      role: app.role,
      score: app.score,
      status: app.status,
      notes: app.notes,
      region,
      location,
      place: pm.place,
      mode: pm.mode,
      highlights: highlightsFor(`${pm.place} | ${region}`, config.highlights),
      archetype,
      categories: categoriesFor(archetype, config.categories),
      decision: reason?.decision ?? "",
      plus: reason?.plus ?? "",
      minus: reason?.minus ?? "",
      legitimacy: headerField(content, "Legitimacy"),
      postingUrl: url,
      flags: flagsFor(app.notes),
      hasReport: Boolean(content),
    };
  });
  return <RolesBoard items={items} categories={config.categories} regions={config.regions} hasHighlights={config.highlights.length > 0} configError={config.error} />;
}
