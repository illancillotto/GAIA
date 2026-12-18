import {
  AlertTriangleIcon, BellIcon, BookOpenIcon, ChartIcon, ClipboardIcon, CpuIcon, FolderIcon, GridIcon, LockIcon, SearchIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";
import { ADMIN_ROLES } from "./navigation-access";

export const wikiNavigationSections: NavigationSection[] = [
  {
    label: "Wiki",
    items: [
      { href: "/wiki", icon: BookOpenIcon, label: "Wiki" },
      {
        href: "/wiki/support", icon: AlertTriangleIcon, label: "Supporto", match: "prefix",
        inactivePathPrefixes: ["/wiki/support/inbox", "/wiki/support/analytics"],
      },
      {
        href: "/wiki/conversations", icon: FolderIcon, label: "Conversazioni", match: "prefix",
        inactivePathPrefixes: ["/wiki/conversations/analytics", "/wiki/conversations/settings"],
      },
    ],
  },
  {
    label: "Amministrazione",
    collapsible: true,
    items: [
      { href: "/wiki/support/inbox", icon: ClipboardIcon, label: "Inbox supporto", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/requests", icon: BellIcon, label: "Richieste", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/support/analytics", icon: ChartIcon, label: "Analytics supporto", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/conversations/analytics", icon: ChartIcon, label: "Analytics conversazioni", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/conversations/settings", icon: LockIcon, label: "Settings conversazioni", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/audit", icon: SearchIcon, label: "Audit tool call", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/telemetry", icon: GridIcon, label: "Telemetria", match: "prefix", roles: ADMIN_ROLES },
      { href: "/wiki/mcp", icon: CpuIcon, label: "MCP sintetico", match: "prefix" },
    ],
  },
];
