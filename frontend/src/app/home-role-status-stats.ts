import type { HomeDashboardData } from "@/app/home-dashboard-data";
import type { CatIndiceOverview } from "@/types/catasto";

export type HomeRoleStatusStat = {
  label: string;
  value: string;
  copy: string;
  icon: string;
};

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("it-IT").format(value);
}

function isRuoloOperationalDistrict(value: string | null | undefined): boolean {
  const normalized = normalizeRuoloDistrictToken(value);
  return normalized.length > 0 && normalized !== "ND" && !isRuoloOutOfDistrict(value);
}

function isRuoloOutOfDistrict(value: string | null | undefined): boolean {
  const normalized = normalizeRuoloDistrictToken(value);
  return normalized === "FD" || normalized.startsWith("FD") || normalized.includes("FUORIDISTRETTO") || normalized.includes("FUORIDISTRETTI");
}

function normalizeRuoloDistrictToken(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

function normalizeRuoloDistrictKey(value: string | null | undefined): string | null {
  if (!isRuoloOperationalDistrict(value)) return null;
  const normalized = String(value).trim().toLowerCase();
  const aliases: Record<string, string> = {
    "291": "29a",
    "292": "29b",
    "293": "29c",
  };
  const canonical = aliases[normalized] ?? normalized;
  return canonical.length === 1 && /^\d$/.test(canonical) ? canonical.padStart(2, "0") : canonical;
}

function countOverviewRoleDistricts(catastoIndiciOverview: CatIndiceOverview): number {
  const roleDistrictKeys = new Set<string>();
  for (const item of catastoIndiciOverview.items) {
    if (item.indice_key === "non_classificato") {
      continue;
    }
    for (const distretto of item.distretti) {
      const normalizedDistrict = normalizeRuoloDistrictKey(distretto.num_distretto);
      if (normalizedDistrict) {
        roleDistrictKeys.add(normalizedDistrict);
      }
    }
  }
  return roleDistrictKeys.size;
}

function countOverviewOutOfDistrictParcels(catastoIndiciOverview: CatIndiceOverview): number {
  return catastoIndiciOverview.items.reduce((total, item) => {
    const analytics = item.distretti_analytics;
    return total + analytics.reduce((subtotal, distretto) => {
      if (!isRuoloOutOfDistrict(distretto.key) && !isRuoloOutOfDistrict(distretto.label)) {
        return subtotal;
      }
      return subtotal + distretto.ruolo_particelle_count;
    }, 0);
  }, 0);
}

export function buildHomeRoleStatusStats(homeData: HomeDashboardData): HomeRoleStatusStat[] {
  const { dashboardSummary, utenzeSummary, ruoloStats, ruoloAnalytics, catastoIndiciOverview } = homeData;
  const latestRuoloYear = ruoloStats.items[0]?.anno_tributario ?? ruoloAnalytics?.anno_tributario ?? catastoIndiciOverview?.anno_riferimento;
  const roleParcels =
    catastoIndiciOverview?.ruolo_reconciliation.particelle_ruolo_totali_count
    ?? ruoloAnalytics?.particelle_summary.total_particelle
    ?? 0;
  let roleDistricts: number;
  let roleOutOfDistrictParcelsFromOverview: number;
  if (catastoIndiciOverview) {
    roleDistricts = countOverviewRoleDistricts(catastoIndiciOverview);
    roleOutOfDistrictParcelsFromOverview = countOverviewOutOfDistrictParcels(catastoIndiciOverview);
  } else {
    roleDistricts = ruoloAnalytics?.distretto_breakdown.filter((item) => isRuoloOperationalDistrict(item.key) && isRuoloOperationalDistrict(item.label)).length ?? 0;
    roleOutOfDistrictParcelsFromOverview = 0;
  }
  const roleOutOfDistrictParcelsFromAnalytics =
    ruoloAnalytics?.distretto_breakdown.reduce((total, item) => {
      if (!isRuoloOutOfDistrict(item.key) && !isRuoloOutOfDistrict(item.label)) {
        return total;
      }
      return total + item.count;
    }, 0) ?? 0;
  const roleOutOfDistrictParcels = roleOutOfDistrictParcelsFromOverview || roleOutOfDistrictParcelsFromAnalytics;
  const nasDataCount = dashboardSummary.nas_users + dashboardSummary.nas_groups + dashboardSummary.shares;
  return [
    {
      label: "Utenti in anagrafica",
      value: formatNumber(utenzeSummary.total_subjects),
      copy: `${formatNumber(utenzeSummary.active_subjects)} attivi nel modulo Utenze`,
      icon: "group",
    },
    {
      label: "Anagrafiche anomale",
      value: formatNumber(utenzeSummary.requires_review),
      copy: "Soggetti Utenze marcati per revisione",
      icon: "warning",
    },
    {
      label: "Ruoli caricati",
      value: formatNumber(ruoloStats.items.length),
      copy: "Annualità ruolo disponibili in GAIA",
      icon: "receipt_long",
    },
    {
      label: "Particelle a ruolo",
      value: formatNumber(roleParcels),
      copy: latestRuoloYear ? `Particelle distinte nel perimetro ruolo ${latestRuoloYear}` : "In attesa dati ruolo",
      icon: "map",
    },
    {
      label: "Particelle FD",
      value: formatNumber(roleOutOfDistrictParcels),
      copy: "Particelle a ruolo agganciate a FD / fuori distretto",
      icon: "wrong_location",
    },
    {
      label: "Distretti",
      value: formatNumber(roleDistricts),
      copy: "Distretti ruolo effettivi, esclusi FD e fuori distretto",
      icon: "account_tree",
    },
    {
      label: "Dati NAS",
      value: formatNumber(nasDataCount),
      copy: `${formatNumber(dashboardSummary.nas_users)} utenti, ${formatNumber(dashboardSummary.nas_groups)} gruppi, ${formatNumber(dashboardSummary.shares)} cartelle`,
      icon: "storage",
    },
  ];
}
