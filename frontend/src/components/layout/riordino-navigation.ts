import { DocumentIcon, FolderIcon, GridIcon, LockIcon } from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";

export const riordinoNavigationSections: NavigationSection[] = [
  {
    label: "Panoramica",
    items: [
      { href: "/riordino", icon: GridIcon, label: "Dashboard" },
      { href: "/riordino/pratiche", icon: FolderIcon, label: "Pratiche", match: "prefix" },
      { href: "/riordino/raccomandate", icon: DocumentIcon, label: "Raccomandate", match: "prefix" },
    ],
  },
  {
    label: "Gestione",
    items: [{ href: "/riordino/configurazione", icon: LockIcon, label: "Configurazione", match: "prefix" }],
  },
];
