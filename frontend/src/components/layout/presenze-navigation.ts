import {
  AlertTriangleIcon, BellIcon, CalendarIcon, CheckIcon, ClipboardIcon, ClockIcon, DocumentIcon, FolderIcon,
  GridIcon, LockIcon, ServerIcon, UserIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES, HR_ROLES } from "./navigation-access";

export const presenzeNavigationSections: NavigationSection[] = [
  {
    label: "Presenze",
    items: [
      { href: "/presenze", icon: GridIcon, label: "Dashboard" },
      { href: "/presenze/giornaliera-individuale", icon: UserIcon, label: "Giornaliera individuale", match: "prefix" },
      { href: "/presenze/giornaliere", icon: CalendarIcon, label: "Giornaliere", match: "prefix" },
      { href: "/presenze/anomalie", icon: AlertTriangleIcon, label: "Anomalie", match: "prefix" },
      {
        href: "/presenze/collaboratori", icon: UsersIcon, label: "Collaboratori e squadre",
        subItems: [
          { href: "/presenze/collaboratori", icon: UserIcon, label: "Collaboratori", match: "prefix" },
          { href: "/presenze/squadre", icon: UsersIcon, label: "Squadre", match: "prefix" },
          { href: "/presenze/organigramma", icon: ClipboardIcon, label: "Organigramma", match: "prefix" },
          { href: "/presenze/assegnazione-territoriale", icon: FolderIcon, label: "Assegnazione territoriale", match: "prefix" },
        ],
      },
      {
        href: "/presenze/recuperi", icon: ClockIcon, label: "Recuperi e banca ore",
        subItems: [
          { href: "/presenze/recuperi", icon: CheckIcon, label: "Recuperi", match: "prefix", roles: HR_ROLES },
          { href: "/presenze/banca-ore", icon: ClockIcon, label: "Banca ore", match: "prefix", roles: HR_ROLES },
        ],
      },
      { href: "/presenze/export", icon: DocumentIcon, label: "Export", match: "prefix" },
    ],
  },
  {
    label: "Amministrazione",
    collapsible: true,
    items: [
      { href: "/presenze/regole", icon: DocumentIcon, label: "Regole", match: "prefix" },
      { href: "/presenze/festivita", icon: CalendarIcon, label: "Festività", match: "prefix", roles: ADMIN_ROLES },
      { href: "/presenze/configurazione", icon: LockIcon, label: "Configurazione", match: "prefix", roles: ADMIN_ROLES },
      { href: "/presenze/whatsapp", icon: BellIcon, label: "Promemoria WhatsApp", match: "prefix", roles: ADMIN_ROLES },
      { href: "/elaborazioni/settings#credenziali-inaz", icon: ServerIcon, label: "Credenziali INAZ" },
    ],
  },
];
