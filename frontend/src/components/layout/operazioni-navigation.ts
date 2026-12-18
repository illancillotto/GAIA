import {
  AlertTriangleIcon, ChartIcon, ClipboardIcon, DocumentIcon, GridIcon, ReceiptIcon, RefreshIcon, TruckIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";

export const operazioniNavigationSections: NavigationSection[] = [
  {
    label: "Operazioni",
    items: [
      { href: "/operazioni", icon: GridIcon, label: "Dashboard" },
      {
        href: "/operazioni/attivita", icon: RefreshIcon, label: "Attività",
        subItems: [
          { href: "/operazioni/attivita", icon: RefreshIcon, label: "Elenco attività", match: "prefix" },
          { href: "/operazioni/attivita-contatori", icon: ClipboardIcon, label: "Attività contatori", match: "prefix" },
        ],
      },
      {
        href: "/operazioni/segnalazioni", icon: AlertTriangleIcon, label: "Segnalazioni",
        subItems: [
          {
            href: "/operazioni/segnalazioni", icon: AlertTriangleIcon, label: "Elenco segnalazioni", match: "prefix",
            inactivePathPrefixes: ["/operazioni/segnalazioni/cruscotto"],
          },
          { href: "/operazioni/segnalazioni/cruscotto", icon: GridIcon, label: "Cruscotto segnalazioni", match: "prefix" },
        ],
      },
      { href: "/operazioni/pratiche", icon: DocumentIcon, label: "Pratiche", match: "prefix" },
      {
        href: "/operazioni/mezzi", icon: TruckIcon, label: "Mezzi e carburante",
        subItems: [
          { href: "/operazioni/mezzi", icon: TruckIcon, label: "Mezzi", match: "prefix" },
          { href: "/operazioni/carte-carburante", icon: ReceiptIcon, label: "Carte carburante", match: "prefix" },
        ],
      },
      { href: "/operazioni/operatori", icon: UsersIcon, label: "Operatori", match: "prefix" },
      { href: "/operazioni/analisi", icon: ChartIcon, label: "Analisi operazioni", match: "prefix" },
    ],
  },
];
