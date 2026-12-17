import {
  BookOpenIcon, DocumentIcon, EyeIcon, GridIcon, LockIcon, MailIcon, MapIcon, ReceiptIcon, RefreshIcon,
  ServerIcon, TruckIcon, UserIcon, UsersIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";

export const elaborazioniNavigationSections: NavigationSection[] = [
  {
    label: "Elaborazioni",
    items: [
      { href: "/elaborazioni", icon: GridIcon, label: "Dashboard" },
      {
        href: "/elaborazioni/presenze-sync", icon: UsersIcon, label: "Persone e mezzi",
        subItems: [
          { href: "/elaborazioni/presenze-sync", icon: RefreshIcon, label: "Presenze INAZ Sync", match: "prefix" },
          { href: "/elaborazioni/bonifica", icon: RefreshIcon, label: "WhiteCompany Sync", match: "prefix" },
          { href: "/elaborazioni/gaia-mobile-sync", icon: ServerIcon, label: "GAIA Mobile Sync", match: "prefix" },
          { href: "/elaborazioni/autodoc", icon: TruckIcon, label: "AUTODOC mezzi", match: "prefix" },
        ],
      },
      {
        href: "/elaborazioni/sister", icon: MapIcon, label: "Catasto e ruolo",
        subItems: [
          { href: "/elaborazioni/sister", icon: EyeIcon, label: "SISTER / Visure", match: "prefix" },
          { href: "/elaborazioni/ade-alignment", icon: MapIcon, label: "Allineamento AdE", match: "prefix" },
          { href: "/elaborazioni/capacitas", icon: BookOpenIcon, label: "Moduli Capacitas", match: "prefix" },
        ],
      },
      { href: "/elaborazioni/anpr", icon: UserIcon, label: "ANPR batch", match: "prefix" },
      {
        href: "/elaborazioni/posta-online", icon: MailIcon, label: "Poste e riscossione",
        subItems: [
          { href: "/elaborazioni/posta-online", icon: DocumentIcon, label: "Poste Online", match: "prefix" },
          { href: "/elaborazioni/step", icon: ReceiptIcon, label: "STEP riscossione", match: "prefix" },
        ],
      },
      { href: "/elaborazioni/settings", icon: LockIcon, label: "Credenziali" },
    ],
  },
];
