import {
  AlertTriangleIcon, ChartIcon, ClipboardIcon, DocumentIcon, FolderIcon, GridIcon, LayersIcon, LockIcon, MapIcon,
  RefreshIcon, SearchIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

export const catastoNavigationSections: NavigationSection[] = [
  {
    label: "Catasto",
    items: [
      { href: "/catasto/gis", icon: MapIcon, label: "Mappa del Catasto", match: "prefix" },
      { href: "/catasto/particelle", icon: GridIcon, label: "Particelle", match: "prefix" },
      { href: "/catasto/domande-irrigue", icon: DocumentIcon, label: "Domande irrigue", match: "prefix" },
      { href: "/catasto/letture-contatori", icon: ClipboardIcon, label: "Contatori irrigui", match: "prefix" },
      { href: "/catasto/elaborazioni-massive", icon: SearchIcon, label: "Elaborazione massiva", match: "prefix" },
      { href: "/catasto/statistiche", icon: ChartIcon, label: "Statistiche", match: "prefix" },
      { href: "/catasto/archive", icon: FolderIcon, label: "Archivio documenti", match: "prefix" },
    ],
  },
  {
    label: "Amministrazione",
    collapsible: true,
    items: [
      { href: "/catasto/anomalie", icon: AlertTriangleIcon, label: "Anomalie", match: "prefix", roles: ADMIN_ROLES },
      { href: "/catasto/import", icon: RefreshIcon, label: "Import", match: "prefix", roles: ADMIN_ROLES },
      {
        href: "/catasto/punti-consegna-configurazione", icon: LockIcon, label: "Config. punti consegna",
        match: "prefix", roles: ADMIN_ROLES,
      },
    ],
  },
];

export const gisNavigationSections: NavigationSection[] = [
  {
    label: "Mappe",
    items: [
      { href: "/gis/catalogo", icon: LayersIcon, label: "Catalogo mappe", match: "prefix" },
      { href: "/catasto/gis", icon: MapIcon, label: "Mappa del Catasto", match: "prefix" },
    ],
  },
  {
    label: "Amministrazione",
    collapsible: true,
    items: [
      { href: "/gis/amministrazione", icon: UsersIcon, label: "Chi vede le mappe", match: "prefix", roles: ADMIN_ROLES },
      { href: "/gis/strumenti", icon: RefreshIcon, label: "Strumenti tecnici", match: "prefix", roles: ADMIN_ROLES },
    ],
  },
];
