import {
  AlertTriangleIcon, CalendarIcon, ClockIcon, GridIcon, LockIcon, PackageIcon, RefreshIcon, SearchIcon, ShieldIcon,
  UserIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

export const meNavigationSections: NavigationSection[] = [
  {
    label: "La mia attività",
    items: [
      { href: "/me", icon: GridIcon, label: "Panoramica" },
      { href: "/me/presenze", icon: CalendarIcon, label: "Presenze" },
      { href: "/me/operativita", icon: RefreshIcon, label: "Operatività" },
      { href: "/me/dotazioni", icon: PackageIcon, label: "Dotazioni" },
      { href: "/me/anomalie", icon: AlertTriangleIcon, label: "Anomalie" },
      { href: "/me/straordinari", icon: ClockIcon, label: "Richiesta straordinari", match: "prefix" },
    ],
  },
];

export const gaiaNavigationSections: NavigationSection[] = [
  {
    label: "Amministrazione",
    items: [
      { href: "/gaia/users", icon: UserIcon, label: "Utenti GAIA", aliases: ["/gaia/users/attivita"] },
      {
        href: "/gaia/users/operatori-cruscotto", icon: UsersIcon, label: "Cruscotto operatori (Dati WhiteCompany)",
        match: "prefix", roles: ADMIN_ROLES,
      },
    ],
  },
];

export const utenzeNavigationSections: NavigationSection[] = [
  {
    label: "Utenze",
    items: [
      { href: "/utenze", icon: GridIcon, label: "Dashboard" },
      { href: "/utenze/subjects", icon: SearchIcon, label: "Elenco contribuenti" },
      { href: "/utenze/import", icon: RefreshIcon, label: "Import dati", match: "prefix" },
    ],
  },
  {
    label: "Amministrazione",
    collapsible: true,
    items: [
      { href: "/utenze/visure-routing-anomalies", icon: AlertTriangleIcon, label: "Anomalie visure", match: "prefix", roles: ADMIN_ROLES },
      { href: "/anagrafica/anpr-config", icon: LockIcon, label: "Config. ANPR", match: "prefix", roles: ADMIN_ROLES },
    ],
  },
];

export const organigrammaNavigationSections: NavigationSection[] = [
  {
    label: "Organigramma",
    items: [
      { href: "/organigramma", icon: UsersIcon, label: "Albero & dettaglio", section: "organigramma.read" },
      { href: "/organigramma#chi-vede-chi", icon: SearchIcon, label: "Chi vede chi", section: "organigramma.read" },
      { href: "/organigramma#override", icon: ShieldIcon, label: "Eccezioni visibilità", section: "organigramma.manage" },
    ],
  },
];

export const dotazioniNavigationSections: NavigationSection[] = [
  { label: "Dotazioni", items: [{ href: "/dotazioni", icon: PackageIcon, label: "Beni e custodie", match: "prefix" }] },
];

export const postaNavigationSections: NavigationSection[] = [
  {
    label: "Posta",
    items: [
      { href: "/posta", icon: SearchIcon, label: "Cerca nella posta" },
      { href: "/posta/caselle", icon: LockIcon, label: "Caselle e accessi", roles: ["super_admin"] },
    ],
  },
];

export const inventoryNavigationSections: NavigationSection[] = [
  { label: "Inventario", items: [{ href: "/inventory", icon: SearchIcon, label: "Dashboard" }] },
];
