import {
  AlertTriangleIcon, BellIcon, CalculatorIcon, CalendarIcon, ChartIcon, ClipboardIcon, ClockIcon, CopyIcon,
  DocumentIcon, GridIcon, LayersIcon, MailIcon, MapIcon, ReceiptIcon, SearchIcon, ShuffleIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationItem, NavigationSection } from "./navigation";

/** L'elenco completo dei contribuenti sta in Utenze: la voce compare solo a chi può aprirlo. */
const contributorListItem: NavigationItem = {
  href: "/utenze/import#utenze-soggetti", icon: SearchIcon, label: "Elenco contribuenti",
};

const debtorsItem: NavigationItem = {
  href: "/ruolo/morosi", icon: AlertTriangleIcon, label: "Avvisi morosi", match: "prefix",
};

const dailyItems: NavigationItem[] = [
  {
    href: "/ruolo/avvisi", icon: ReceiptIcon, label: "Avvisi e pagamenti",
    subItems: [
      { href: "/ruolo/avvisi", icon: DocumentIcon, label: "Avvisi", match: "prefix" },
      {
        href: "/ruolo/tributi", icon: ReceiptIcon, label: "Tributi", match: "prefix",
        inactivePathPrefixes: ["/ruolo/tributi/solleciti", "/ruolo/tributi/registro-avvisi"],
      },
    ],
  },
  {
    href: "/ruolo/tributi/solleciti", icon: BellIcon, label: "Solleciti e notifiche",
    subItems: [
      { href: "/ruolo/tributi/solleciti", icon: BellIcon, label: "Invio solleciti", match: "prefix" },
      { href: "/ruolo/tributi/registro-avvisi", icon: ClipboardIcon, label: "Notifiche e recupero (STEP)", match: "prefix" },
      { href: "/ruolo/raccomandate", icon: MailIcon, label: "Raccomandate", match: "prefix" },
    ],
  },
  { href: "/ruolo/pratiche", icon: CalendarIcon, label: "Rateizzazioni", match: "prefix" },
  {
    href: "/ruolo/crea-avviso", icon: CopyIcon, label: "Crea avviso", match: "prefix",
    inactivePathPrefixes: ["/ruolo/crea-avviso/distretti"],
  },
  { href: "/ruolo/scarichi", icon: LayersIcon, label: "Scarichi", match: "prefix" },
];

const administrationSection: NavigationSection = {
  label: "Amministrazione",
  collapsible: true,
  items: [
    { href: "/ruolo", icon: GridIcon, label: "Dashboard" },
    { href: "/ruolo/crea-avviso/distretti", icon: ShuffleIcon, label: "Cambi di distretto", match: "prefix" },
    { href: "/ruolo/particelle", icon: MapIcon, label: "Storico e recupero particelle", match: "prefix" },
    {
      href: "/ruolo/calcolo-gaia", aliases: ["/ruolo/controlli-capacitas"], icon: CalculatorIcon,
      label: "Calcolo e scostamenti", match: "prefix",
    },
    { href: "/ruolo/stats", icon: ChartIcon, label: "Statistiche", match: "prefix" },
    { href: "/ruolo/import", icon: ClockIcon, label: "Storico workflow", match: "prefix" },
  ],
};

export function getRuoloNavigationSections(grantedSectionKeys: string[]): NavigationSection[] {
  const canOpenContributorList = grantedSectionKeys.includes("utenze.subjects");
  const contributors: NavigationItem = {
    href: debtorsItem.href, icon: UsersIcon, label: "Contribuenti",
    subItems: canOpenContributorList ? [debtorsItem, contributorListItem] : [debtorsItem],
  };
  return [{ label: "Ruolo", items: [contributors, ...dailyItems] }, administrationSection];
}
