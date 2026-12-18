import {
  AlertTriangleIcon, BellIcon, CalculatorIcon, CalendarIcon, ChartIcon, ClipboardIcon, ClockIcon, CopyIcon,
  DocumentIcon, GridIcon, LayersIcon, MailIcon, MapIcon, ReceiptIcon, SearchIcon, ShuffleIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationItem, NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

const dailyItems: NavigationItem[] = [
  {
    href: "/ruolo/morosi", icon: UsersIcon, label: "Contribuenti",
    subItems: [
      { href: "/ruolo/morosi", icon: AlertTriangleIcon, label: "Avvisi morosi", match: "prefix", section: "ruolo.tributi.view" },
      { href: "/utenze/subjects", icon: SearchIcon, label: "Elenco contribuenti", section: "utenze.subjects" },
    ],
  },
  {
    href: "/ruolo/avvisi", icon: ReceiptIcon, label: "Avvisi e pagamenti",
    subItems: [
      { href: "/ruolo/avvisi", icon: DocumentIcon, label: "Avvisi", match: "prefix", section: "ruolo.avvisi" },
      {
        href: "/ruolo/tributi", icon: ReceiptIcon, label: "Tributi", match: "prefix", section: "ruolo.tributi.view",
        inactivePathPrefixes: ["/ruolo/tributi/solleciti", "/ruolo/tributi/registro-avvisi"],
      },
    ],
  },
  {
    href: "/ruolo/tributi/solleciti", icon: BellIcon, label: "Solleciti e notifiche",
    subItems: [
      {
        href: "/ruolo/tributi/solleciti", aliases: ["/gaia/communications"], icon: BellIcon, label: "Invio solleciti",
        match: "prefix", section: "ruolo.tributi.view",
      },
      { href: "/ruolo/tributi/registro-avvisi", icon: ClipboardIcon, label: "Notifiche e recupero (STEP)", match: "prefix", section: "ruolo.tributi.view" },
      { href: "/ruolo/raccomandate", icon: MailIcon, label: "Raccomandate", match: "prefix", section: "ruolo.tributi.view" },
    ],
  },
  { href: "/ruolo/pratiche", icon: CalendarIcon, label: "Rateizzazioni", match: "prefix", section: "ruolo.tributi.view" },
  {
    href: "/ruolo/crea-avviso", icon: CopyIcon, label: "Crea avviso", match: "prefix", section: "ruolo.tributi.view",
    inactivePathPrefixes: ["/ruolo/crea-avviso/distretti"],
  },
  { href: "/ruolo/scarichi", icon: LayersIcon, label: "Scarichi", match: "prefix", section: "ruolo.scarichi.view" },
];

const administrationSection: NavigationSection = {
  label: "Amministrazione",
  collapsible: true,
  items: [
    { href: "/ruolo", icon: GridIcon, label: "Dashboard", section: "ruolo.dashboard" },
    { href: "/ruolo/crea-avviso/distretti", icon: ShuffleIcon, label: "Cambi di distretto", match: "prefix", section: "ruolo.tributi.view" },
    { href: "/ruolo/particelle", icon: MapIcon, label: "Storico e recupero particelle", match: "prefix", section: "ruolo.avvisi" },
    {
      href: "/ruolo/calcolo-gaia", aliases: ["/ruolo/controlli-capacitas"], icon: CalculatorIcon,
      label: "Calcolo e scostamenti", match: "prefix", section: "ruolo.stats",
    },
    { href: "/ruolo/stats", icon: ChartIcon, label: "Statistiche", match: "prefix", section: "ruolo.stats" },
    {
      href: "/ruolo/import", icon: ClockIcon, label: "Storico workflow", match: "prefix",
      section: "ruolo.import", roles: ADMIN_ROLES,
    },
  ],
};

export const ruoloNavigationSections: NavigationSection[] = [{ label: "Ruolo", items: dailyItems }, administrationSection];
