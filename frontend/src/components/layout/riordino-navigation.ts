import { ClipboardIcon, FolderIcon, GridIcon, LockIcon, MailIcon } from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

export const riordinoNavigationSections: NavigationSection[] = [
  {
    label: "Riordino",
    items: [
      { href: "/riordino", icon: GridIcon, label: "Dashboard" },
      { href: "/riordino/indagini", icon: ClipboardIcon, label: "Indagini", match: "prefix", section: "riordino.indagini" },
      { href: "/riordino/pratiche", icon: FolderIcon, label: "Pratiche", match: "prefix" },
      { href: "/riordino/raccomandate", icon: MailIcon, label: "Raccomandate", match: "prefix", section: "riordino.raccomandate" },
      {
        href: "/riordino/configurazione", icon: LockIcon, label: "Configurazione", match: "prefix",
        section: "riordino.config", roles: ADMIN_ROLES,
      },
    ],
  },
];
