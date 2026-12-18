import type { ComponentType, SVGProps } from "react";

import {
  BookOpenIcon,
  ClipboardIcon,
  ClockIcon,
  CpuIcon,
  HardDriveIcon,
  LayersIcon,
  MailIcon,
  MapIcon,
  NetworkIcon,
  PackageIcon,
  ReceiptIcon,
  ShuffleIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { hasUserModuleAccess } from "@/lib/module-access";
import { canManageUsers as canManageGaiaUsers } from "@/lib/user-management-policy";
import type { CurrentUser } from "@/types/api";

import { elaborazioniNavigationSections } from "./elaborazioni-navigation";
import { getNasNavigationSections, networkNavigationSections } from "./informatica-navigation";
import { getVisibleSections } from "./navigation-access";
import { operazioniNavigationSections } from "./operazioni-navigation";
import {
  dotazioniNavigationSections, gaiaNavigationSections, inventoryNavigationSections, meNavigationSections, postaNavigationSections,
  organigrammaNavigationSections, utenzeNavigationSections,
} from "./persone-navigation";
import { presenzeNavigationSections } from "./presenze-navigation";
import { riordinoNavigationSections } from "./riordino-navigation";
import { ruoloNavigationSections } from "./ruolo-navigation";
import { catastoNavigationSections, gisNavigationSections } from "./territorio-navigation";
import { wikiNavigationSections } from "./wiki-navigation";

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
  /** Se presente, la voce compare solo a questi ruoli: stessa regola della pagina o delle sue API. */
  roles?: string[];
  /** Se presente, la voce compare solo a chi ha questo permesso di sezione. */
  section?: string;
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
  const sections = currentModuleKey === "nas_control"
    ? getNasNavigationSections(reviewBadge, userBadge)
    : moduleSections[currentModuleKey] ?? inventoryNavigationSections;
  return getVisibleSections(sections, { role: currentUserRole, grantedSectionKeys });
}

const moduleSections: Record<Exclude<CurrentModuleKey, "nas_control">, NavigationSection[]> = {
  me: meNavigationSections,
  gaia: gaiaNavigationSections,
  gis: gisNavigationSections,
  catasto: catastoNavigationSections,
  riordino: riordinoNavigationSections,
  utenze: utenzeNavigationSections,
  ruolo: ruoloNavigationSections,
  posta: postaNavigationSections,
  presenze: presenzeNavigationSections,
  operazioni: operazioniNavigationSections,
  dotazioni: dotazioniNavigationSections,
  organigramma: organigrammaNavigationSections,
  network: networkNavigationSections,
  inventory: inventoryNavigationSections,
  elaborazioni: elaborazioniNavigationSections,
  wiki: wikiNavigationSections,
};
