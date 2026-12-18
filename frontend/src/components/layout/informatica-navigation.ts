import {
  AlertTriangleIcon, BellIcon, ChartIcon, CheckIcon, FolderIcon, GridIcon, LockIcon, MapIcon, RefreshIcon, SearchIcon,
  ServerIcon, ShieldIcon, ShuffleIcon, UserIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

export function getNasNavigationSections(reviewBadge: number, userBadge: number): NavigationSection[] {
  return [{
    label: "NAS Control",
    items: [
      { href: "/nas-control", icon: GridIcon, label: "Dashboard" },
      {
        href: "/nas-control/users", icon: UserIcon, label: "Utenti", match: "prefix", section: "accessi.users",
        badge: userBadge || undefined,
      },
      { href: "/nas-control/groups", icon: UsersIcon, label: "Gruppi" },
      { href: "/nas-control/shares", icon: FolderIcon, label: "Cartelle condivise", match: "prefix" },
      { href: "/nas-control/effective-permissions", icon: LockIcon, label: "Permessi effettivi" },
      {
        href: "/nas-control/reviews", icon: CheckIcon, label: "Review NAS",
        badge: reviewBadge || undefined, badgeVariant: "danger",
      },
      { href: "/nas-control/sync", icon: RefreshIcon, label: "Sincronizzazione" },
    ],
  }];
}

export const networkNavigationSections: NavigationSection[] = [
  {
    label: "Rete",
    items: [
      { href: "/network", icon: GridIcon, label: "Dashboard" },
      { href: "/network/devices", icon: ServerIcon, label: "Dispositivi", match: "prefix" },
      { href: "/network/alerts", icon: AlertTriangleIcon, label: "Alert" },
      {
        href: "/network/firewalls", icon: ShieldIcon, label: "Firewall e VPN",
        subItems: [
          { href: "/network/firewalls", icon: ShieldIcon, label: "Firewall", match: "prefix" },
          { href: "/network/vpn-access", icon: LockIcon, label: "Accessi VPN", match: "prefix", roles: ADMIN_ROLES },
          { href: "/network/vpn-bypass", icon: ShuffleIcon, label: "VPN / Proxy Bypass", match: "prefix" },
          { href: "/network/sophos", icon: BellIcon, label: "Sophos", match: "prefix" },
        ],
      },
      { href: "/network/floor-plan", icon: MapIcon, label: "Planimetria" },
      { href: "/network/scans", icon: SearchIcon, label: "Scansioni", match: "prefix" },
      { href: "/network/statistics", icon: ChartIcon, label: "Statistiche", match: "prefix" },
    ],
  },
];
