import type { ComponentType, SVGProps } from "react";

import {
  AlertTriangleIcon,
  BellIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckIcon,
  ClipboardIcon,
  ClockIcon,
  CpuIcon,
  DocumentIcon,
  FolderIcon,
  GridIcon,
  HardDriveIcon,
  LayersIcon,
  LockIcon,
  MailIcon,
  MapIcon,
  NetworkIcon,
  PackageIcon,
  ReceiptIcon,
  RefreshIcon,
  SearchIcon,
  ServerIcon,
  ShieldIcon,
  ShuffleIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { hasUserModuleAccess } from "@/lib/module-access";
import { canManageUsers as canManageGaiaUsers } from "@/lib/user-management-policy";
import type { CurrentUser } from "@/types/api";

import { elaborazioniNavigationSections } from "./elaborazioni-navigation";
import { presenzeNavigationSections } from "./presenze-navigation";
import { riordinoNavigationSections } from "./riordino-navigation";
import { getRuoloNavigationSections } from "./ruolo-navigation";

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

export type CurrentModuleKey =
  | "nas_control"
  | "me"
  | "network"
  | "inventory"
  | "dotazioni"
  | "gis"
  | "catasto"
  | "elaborazioni"
  | "utenze"
  | "gaia"
  | "operazioni"
  | "riordino"
  | "ruolo"
  | "posta"
  | "presenze"
  | "organigramma"
  | "wiki";

export type NavigationItem = {
  href: string;
  label: string;
  icon: IconComponent;
  aliases?: string[];
  badge?: number;
  badgeVariant?: "danger" | "warning";
  match?: "exact" | "prefix";
  disabled?: boolean;
  inactiveWhenHash?: string;
  inactivePathPrefixes?: string[];
  /** Pagine raccolte sotto la voce: nella sidebar compaiono solo quando una di loro è aperta. */
  subItems?: NavigationItem[];
};

export type NavigationSection = {
  label: string;
  items: NavigationItem[];
  /** Sezione chiusa all'apertura, salvo quando contiene la pagina corrente. */
  collapsible?: boolean;
};

export type PlatformModule = {
  href: string;
  label: string;
  icon: IconComponent;
  aliases?: string[];
  isVisible?: (currentUser: CurrentUser) => boolean;
};

type ModuleNavigationOptions = {
  currentModuleKey: CurrentModuleKey;
  reviewBadge?: number;
  userBadge?: number;
  grantedSectionKeys?: string[];
  currentUserRole?: string;
};

const currentModuleLabels: Record<CurrentModuleKey, string> = {
  gaia: "Utenti GAIA",
  me: "La mia attività",
  nas_control: "NAS Control",
  elaborazioni: "Elaborazioni",
  gis: "GIS Platform",
  catasto: "Catasto",
  utenze: "Utenze",
  network: "Rete",
  inventory: "Inventario",
  dotazioni: "Dotazioni",
  operazioni: "Operazioni",
  riordino: "Riordino",
  ruolo: "Ruolo",
  posta: "Posta",
  presenze: "Presenze",
  organigramma: "Organigramma",
  wiki: "Wiki",
};

const platformModules: PlatformModule[] = [
  {
    href: "/dotazioni",
    label: "Dotazioni",
    icon: PackageIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "dotazioni"),
  },
  { href: "/me", label: "La mia attività", icon: UserIcon },
  {
    href: "/nas-control",
    label: "NAS Control",
    icon: HardDriveIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "accessi"),
  },
  {
    href: "/network",
    label: "Rete",
    icon: NetworkIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "rete"),
  },
  {
    href: "/inventory",
    label: "Inventario",
    icon: ClipboardIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "inventario"),
  },
  {
    href: "/gis/catalogo",
    aliases: ["/gis"],
    label: "GIS Platform",
    icon: LayersIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "gis"),
  },
  {
    href: "/catasto",
    label: "Catasto",
    icon: MapIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "catasto"),
  },
  {
    href: "/elaborazioni",
    label: "Elaborazioni",
    icon: CpuIcon,
    isVisible: (currentUser) => currentUser.role === "super_admin",
  },
  {
    href: "/utenze",
    label: "Utenze",
    icon: UsersIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "utenze"),
  },
  {
    href: "/operazioni",
    label: "Operazioni",
    icon: TruckIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "operazioni"),
  },
  {
    href: "/riordino",
    label: "Riordino",
    icon: ShuffleIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "riordino"),
  },
  {
    href: "/ruolo",
    aliases: ["/gaia/communications"],
    label: "Ruolo",
    icon: ReceiptIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "ruolo"),
  },
  {
    href: "/posta",
    label: "Posta",
    icon: MailIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "posta"),
  },
  {
    href: "/presenze",
    label: "Presenze",
    icon: ClockIcon,
    isVisible: (currentUser) => hasUserModuleAccess(currentUser, "presenze"),
  },
  { href: "/wiki", label: "Wiki", icon: BookOpenIcon },
];

function item(
  href: string,
  icon: IconComponent,
  label: string,
  options: Omit<NavigationItem, "href" | "icon" | "label"> = {},
): NavigationItem {
  return { href, icon, label, ...options };
}

const gisAdminItems: NavigationItem[] = [
  item("/gis/strumenti", RefreshIcon, "Strumenti GIS", { match: "prefix" }),
  item("/gis/amministrazione", LockIcon, "Chi vede le mappe", { match: "prefix" }),
];

function isAdministrativeRole(role: string | undefined): boolean {
  return role === "admin" || role === "super_admin";
}

export function getCurrentModuleKey(pathname: string): CurrentModuleKey {
  const routes: [string, CurrentModuleKey][] = [
    ["/gaia/users", "gaia"], ["/gaia/communications", "ruolo"], ["/me", "me"], ["/nas-control", "nas_control"],
    ["/elaborazioni", "elaborazioni"], ["/gis", "gis"], ["/catasto", "catasto"],
    ["/utenze", "utenze"], ["/anagrafica", "utenze"], ["/network", "network"],
    ["/inventory", "inventory"], ["/dotazioni", "dotazioni"], ["/operazioni", "operazioni"],
    ["/riordino", "riordino"], ["/ruolo", "ruolo"], ["/posta", "posta"], ["/presenze", "presenze"],
    ["/organigramma", "organigramma"], ["/wiki", "wiki"],
  ];
  return routes.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? "nas_control";
}

export function getCurrentModuleLabel(currentModuleKey: CurrentModuleKey): string {
  return currentModuleLabels[currentModuleKey];
}

export { canManageUsers as canManageGaiaUsers } from "@/lib/user-management-policy";

export function canAccessOperatorDashboard(currentUser: CurrentUser): boolean {
  return (
    currentUser.role === "admin" ||
    currentUser.role === "super_admin" ||
    currentUser.enabled_modules.includes("operazioni")
  );
}

export function getVisiblePlatformModules(currentUser: CurrentUser): PlatformModule[] {
  return platformModules.filter(({ isVisible }) => (isVisible ? isVisible(currentUser) : true));
}

export function getActivePlatformModule(pathname: string, currentUser: CurrentUser): PlatformModule | undefined {
  return getVisiblePlatformModules(currentUser).find(
    ({ href, aliases = [] }) =>
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      aliases.some((alias) => pathname === alias || pathname.startsWith(`${alias}/`)),
  );
}

export function getAdminNavigationItems(currentUser: CurrentUser): NavigationItem[] {
  if (!canManageGaiaUsers(currentUser)) {
    return [];
  }

  return [
    item("/gaia/users", UserIcon, "Utenti GAIA", { match: "prefix" }),
    item("/gaia/users/operatori-cruscotto", UserIcon, "Cruscotto operatori (Dati WhiteCompany)", { match: "prefix", disabled: currentUser.role === "ced" }),
  ];
}

export function getSidebarState(currentUser: CurrentUser, pathname: string) {
  const currentModuleKey = getCurrentModuleKey(pathname);
  return {
    currentModuleKey,
    currentModuleLabel: getCurrentModuleLabel(currentModuleKey),
    canManageGaiaUsers: canManageGaiaUsers(currentUser),
    canAccessOperatorDashboard: canAccessOperatorDashboard(currentUser),
  };
}

export function getModuleSections({
  currentModuleKey,
  reviewBadge = 0,
  userBadge = 0,
  grantedSectionKeys = [],
  currentUserRole,
}: ModuleNavigationOptions): NavigationSection[] {
  const canAccessUsersSection = grantedSectionKeys.includes("accessi.users");
  const canAccessUtenzeAnprConfig = isAdministrativeRole(currentUserRole);
  const canManageCatastoAdmin = isAdministrativeRole(currentUserRole);
  const canManageGisAdmin = isAdministrativeRole(currentUserRole);
  const canManageUtenzeAdmin = isAdministrativeRole(currentUserRole);
  const canReadOrganigramma = grantedSectionKeys.includes("organigramma.read");
  const canManageOrganigramma = grantedSectionKeys.includes("organigramma.manage");

  switch (currentModuleKey) {
    case "nas_control":
      return [
        {
          label: "Panoramica",
          items: [
            item("/nas-control", GridIcon, "Dashboard"),
            item("/nas-control/sync", RefreshIcon, "Sincronizzazione"),
          ],
        },
        {
          label: "Dominio NAS",
          items: [
            item("/nas-control/users", UserIcon, "Utenti", {
              badge: canAccessUsersSection ? userBadge || undefined : undefined,
              disabled: !canAccessUsersSection,
              match: "prefix",
            }),
            item("/nas-control/groups", UsersIcon, "Gruppi"),
            item("/nas-control/shares", FolderIcon, "Cartelle condivise", { match: "prefix" }),
            item("/nas-control/effective-permissions", LockIcon, "Permessi effettivi"),
          ],
        },
        {
          label: "Validazione",
          items: [
            item("/nas-control/reviews", CheckIcon, "Review NAS", {
              badge: reviewBadge || undefined,
              badgeVariant: "danger",
            }),
            item("/nas-control/reports", DocumentIcon, "Report"),
          ],
        },
      ];
    case "me":
      return [
        {
          label: "Self service",
          items: [
            item("/me", GridIcon, "Panoramica"),
            item("/me/presenze", CalendarIcon, "Presenze"),
            item("/me/operativita", RefreshIcon, "Operatività"),
            item("/me/dotazioni", ServerIcon, "Dotazioni"),
            item("/me/anomalie", AlertTriangleIcon, "Anomalie"),
            item("/me/straordinari", DocumentIcon, "Richiesta straordinari", { match: "prefix" }),
          ],
        },
      ];
    case "catasto":
      return [
        {
          label: "Panoramica",
          items: [item("/catasto/gis", GridIcon, "GIS", { match: "prefix" }), item("/catasto/statistiche", BookOpenIcon, "Statistiche", { match: "prefix" })],
        },
        {
          label: "Catasto operativo",
          items: [
            item("/catasto/particelle", FolderIcon, "Particelle", { match: "prefix" }),
            item("/catasto/domande-irrigue", DocumentIcon, "Domande irrigue", { match: "prefix" }),
            item("/catasto/letture-contatori", DocumentIcon, "Contatori irrigui", { match: "prefix" }),
            item("/catasto/anomalie", AlertTriangleIcon, "Anomalie", { match: "prefix" }),
            item("/catasto/elaborazioni-massive", UserIcon, "Elaborazione massiva", { match: "prefix" }),
            item("/catasto/import", RefreshIcon, "Import", { match: "prefix" }),
            ...(canManageCatastoAdmin
              ? [item("/catasto/punti-consegna-configurazione", LockIcon, "Config. punti consegna", { match: "prefix" })]
              : []),
          ],
        },
        {
          label: "Link rapidi",
          items: [item("/catasto/archive", DocumentIcon, "Archivio documenti", { match: "prefix" })],
        },
      ];
    case "gis":
      return [
        {
          label: "Piattaforma",
          items: [
            item("/gis/catalogo", GridIcon, "Catalogo mappe", { match: "prefix" }),
            ...(canManageGisAdmin ? gisAdminItems : []),
          ],
        },
        {
          label: "Workspace dominio",
          items: [item("/catasto/gis", GridIcon, "GIS Catasto", { match: "prefix" })],
        },
      ];
    case "elaborazioni":
      return elaborazioniNavigationSections;
    case "network":
      return [
        {
          label: "Panoramica",
          items: [
            item("/network", GridIcon, "Dashboard"),
            item("/network/devices", ServerIcon, "Dispositivi", { match: "prefix" }),
            item("/network/firewalls", ShieldIcon, "Firewall", { match: "prefix" }),
            item("/network/vpn-access", ShieldIcon, "Accessi VPN", { match: "prefix" }),
            item("/network/vpn-bypass", ShieldIcon, "VPN / Proxy Bypass", { match: "prefix" }),
            item("/network/statistics", SearchIcon, "Statistiche", { match: "prefix" }),
            item("/network/floor-plan", FolderIcon, "Planimetria"),
            item("/network/alerts", AlertTriangleIcon, "Alert"),
            item("/network/scans", RefreshIcon, "Scansioni", { match: "prefix" }),
            item("/network/sophos", BellIcon, "Sophos", { match: "prefix" }),
          ],
        },
      ];
    case "gaia":
      return [
        {
          label: "Amministrazione",
          items: [
            item("/gaia/users", UserIcon, "Utenti GAIA", { aliases: ["/gaia/users/attivita"] }),
            item("/gaia/users/operatori-cruscotto", AlertTriangleIcon, "Cruscotto operatori (Dati WhiteCompany)", { match: "prefix" }),
          ],
        },
      ];
    case "utenze":
      return [
        {
          label: "Panoramica",
          items: [
            item("/utenze", GridIcon, "Dashboard"),
            item("/utenze/import", RefreshIcon, "Import dati", { match: "prefix" }),
            ...(canManageUtenzeAdmin
              ? [item("/utenze/visure-routing-anomalies", AlertTriangleIcon, "Anomalie visure", { match: "prefix" })]
              : []),
            ...(canAccessUtenzeAnprConfig
              ? [item("/anagrafica/anpr-config", LockIcon, "Config. ANPR", { match: "prefix" })]
              : []),
          ],
        },
      ];
    case "operazioni":
      return [
        {
          label: "Panoramica",
          items: [item("/operazioni", GridIcon, "Dashboard")],
        },
        {
          label: "Analisi",
          items: [item("/operazioni/analisi", CalendarIcon, "Analisi operazioni", { match: "prefix" })],
        },
        {
          label: "Gestione",
          items: [
            item("/operazioni/operatori", UsersIcon, "Operatori", { match: "prefix" }),
            item("/operazioni/carte-carburante", DocumentIcon, "Carte carburante", { match: "prefix" }),
            item("/operazioni/mezzi", TruckIcon, "Mezzi", { match: "prefix" }),
            item("/operazioni/attivita", RefreshIcon, "Attività", { match: "prefix" }),
            item("/operazioni/attivita-contatori", DocumentIcon, "Attività contatori", { match: "prefix" }),
            item("/operazioni/segnalazioni/cruscotto", GridIcon, "Cruscotto segnalazioni", { match: "prefix" }),
            item("/operazioni/segnalazioni", AlertTriangleIcon, "Segnalazioni", { match: "prefix" }),
            item("/operazioni/pratiche", DocumentIcon, "Pratiche", { match: "prefix" }),
          ],
        },
      ];
    case "riordino":
      return riordinoNavigationSections;
    case "ruolo":
      return getRuoloNavigationSections(grantedSectionKeys);
    case "presenze":
      return presenzeNavigationSections;
    case "organigramma":
      return [
        {
          label: "Organigramma",
          items: [
            item("/organigramma", UsersIcon, "Albero & dettaglio", { disabled: !canReadOrganigramma }),
            item("/organigramma#chi-vede-chi", SearchIcon, "Chi vede chi", { disabled: !canReadOrganigramma }),
          ],
        },
        ...(canManageOrganigramma
          ? [
              {
                label: "Gestione",
                items: [item("/organigramma#override", ShieldIcon, "Eccezioni visibilità")],
              },
            ]
          : []),
      ];
    case "wiki":
      return [
        {
          label: "Panoramica",
          items: [
            item("/wiki", DocumentIcon, "Wiki"),
            item("/wiki/mcp", DocumentIcon, "MCP sintetico", { match: "prefix" }),
            item("/wiki/support", AlertTriangleIcon, "Supporto", { match: "prefix" }),
            item("/wiki/conversations", FolderIcon, "Conversazioni", { match: "prefix" }),
            item("/wiki/conversations/analytics", CalendarIcon, "Analytics conversazioni", { match: "prefix" }),
            item("/wiki/conversations/settings", DocumentIcon, "Settings conversazioni", { match: "prefix" }),
          ],
        },
        {
          label: "Governance",
          items: [
            item("/wiki/support/inbox", AlertTriangleIcon, "Inbox supporto", { match: "prefix" }),
            item("/wiki/support/analytics", CalendarIcon, "Analytics supporto", { match: "prefix" }),
            item("/wiki/requests", BellIcon, "Richieste", { match: "prefix" }),
            item("/wiki/audit", SearchIcon, "Audit tool call", { match: "prefix" }),
            item("/wiki/telemetry", GridIcon, "Telemetria", { match: "prefix" }),
          ],
        },
      ];
    default:
      return (standaloneModuleSections[currentModuleKey] ?? standaloneModuleSections.inventory)(currentUserRole);
  }
}

const postaAdminItems: NavigationItem[] = [item("/posta/caselle", LockIcon, "Caselle e accessi")];

const standaloneModuleSections: Record<string, (role?: string) => NavigationSection[]> = {
  inventory: () => [{ label: "Panoramica", items: [item("/inventory", SearchIcon, "Dashboard")] }],
  dotazioni: () => [{ label: "Dotazioni", items: [item("/dotazioni", SearchIcon, "Beni e custodie", { match: "prefix" })] }],
  posta: (role) => [
    { label: "Posta", items: [item("/posta", SearchIcon, "Cerca nella posta"), ...(role === "super_admin" ? postaAdminItems : [])] },
  ],
};
