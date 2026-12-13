type ContextRuleMode = "path" | "query" | "lookup" | "fixed";
type ContextRule = readonly [prefix: string, base: string, mode: ContextRuleMode];

const CONTEXT_RULES: readonly ContextRule[] = [
  ["catasto.particelle.", "/catasto/particelle", "path"],
  ["accessi.shares.", "/nas-control/shares", "lookup"],
  ["accessi.share.", "/nas-control/shares", "query"],
  ["accessi.nas-users.", "/nas-control/users", "lookup"],
  ["accessi.permissions.", "/gaia/users", "fixed"],
  ["utenze.subjects.", "/utenze", "path"],
  ["ruolo.subjects.", "/ruolo/avvisi", "lookup"],
  ["riordino.practices.", "/riordino/pratiche", "path"],
  ["operazioni.cases.", "/operazioni/pratiche", "path"],
  ["operazioni.activities.", "/operazioni/attivita", "path"],
];

const MODULE_HREFS = new Map<string, string>([
  ["accessi", "/nas-control"],
  ["catasto", "/catasto"],
  ["operazioni", "/operazioni"],
  ["riordino", "/riordino"],
  ["ruolo", "/ruolo"],
  ["utenze", "/utenze"],
]);

function buildContextRuleHref([prefix, base, mode]: ContextRule, contextKey: string): string {
  const suffix = contextKey.slice(prefix.length);
  if (mode === "path") {
    return `${base}/${suffix}`;
  }
  if (mode === "fixed" || (mode === "lookup" && suffix === "lookup")) {
    return base;
  }
  return `${base}?q=${encodeURIComponent(suffix)}`;
}

export function buildWikiContextHref(entityKey?: string | null, moduleKey?: string | null): string | null {
  const contextKey = entityKey ?? "";
  const rule = CONTEXT_RULES.find(([prefix]) => contextKey.startsWith(prefix));
  if (rule) {
    return buildContextRuleHref(rule, contextKey);
  }
  return MODULE_HREFS.get(moduleKey ?? "") ?? null;
}
