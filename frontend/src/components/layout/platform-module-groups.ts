import { getVisiblePlatformModules, type PlatformModule } from "@/components/layout/navigation";
import type { CurrentUser } from "@/types/api";

export type PlatformModuleEntry = PlatformModule & { description: string };

export type PlatformModuleGroup = {
  key: string;
  label: string;
  modules: PlatformModuleEntry[];
};

const GROUPS: { key: string; label: string; hrefs: string[] }[] = [
  { key: "territorio", label: "Territorio", hrefs: ["/gis/catalogo", "/catasto", "/riordino"] },
  { key: "contribuenza", label: "Contribuenza", hrefs: ["/utenze", "/ruolo"] },
  { key: "persone", label: "Persone e mezzi", hrefs: ["/presenze", "/operazioni", "/dotazioni"] },
  { key: "informatica", label: "Informatica", hrefs: ["/nas-control", "/network", "/inventory", "/elaborazioni"] },
  { key: "posta", label: "Posta", hrefs: ["/posta"] },
  { key: "wiki", label: "Wiki", hrefs: ["/wiki"] },
];

const DESCRIPTIONS: Record<string, string> = {
  "/gis/catalogo": "Mappa, layer e viste geospaziali",
  "/catasto": "Particelle, visure e distretti",
  "/riordino": "Pratiche di riordino fondiario",
  "/utenze": "Soggetti, documenti e avvisi",
  "/ruolo": "Avvisi, tributi e solleciti",
  "/posta": "Copia di PEC ed email, ricerca e allegati",
  "/presenze": "Timbrature, anomalie e straordinari",
  "/operazioni": "Mezzi, carburante e attività sul campo",
  "/dotazioni": "Beni e custodie",
  "/nas-control": "Cartelle, gruppi e permessi",
  "/network": "Dispositivi, scansioni e traffico",
  "/inventory": "Apparati e asset informatici",
  "/elaborazioni": "Worker e job programmati",
  "/wiki": "Procedure e documentazione",
};

/** Moduli visibili all'utente, raggruppati per la barra in alto. "La mia attività" sta nel menu utente. */
export function getVisiblePlatformModuleGroups(currentUser: CurrentUser): PlatformModuleGroup[] {
  const visible = new Map(getVisiblePlatformModules(currentUser).map((module) => [module.href, module]));
  return GROUPS.map(({ key, label, hrefs }) => ({
    key,
    label,
    modules: hrefs.flatMap((href) => {
      const entry = visible.get(href);
      return entry ? [{ ...entry, description: DESCRIPTIONS[href] }] : [];
    }),
  })).filter((group) => group.modules.length > 0);
}

export function isPlatformModuleActive(module: PlatformModule, pathname: string): boolean {
  return [module.href, ...(module.aliases ?? [])].some((base) => pathname === base || pathname.startsWith(`${base}/`));
}
