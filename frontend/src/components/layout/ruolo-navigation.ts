import { CopyIcon, DocumentIcon, FolderIcon, GridIcon, LockIcon, RefreshIcon, SearchIcon } from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";

export const ruoloNavigationSections: NavigationSection[] = [
  { label: "Panoramica", items: [{ href: "/ruolo", icon: GridIcon, label: "Dashboard" }] },
  { label: "Dati", items: [
    { href: "/ruolo/avvisi", icon: DocumentIcon, label: "Avvisi", match: "prefix" },
    {
      href: "/ruolo/crea-avviso", icon: CopyIcon, label: "Crea avviso", match: "prefix",
      inactivePathPrefixes: ["/ruolo/crea-avviso/distretti"],
    },
    { href: "/ruolo/crea-avviso/distretti", icon: GridIcon, label: "Cambi di distretto", match: "prefix" },
    {
      href: "/ruolo/tributi", icon: LockIcon, label: "Tributi", match: "prefix",
      inactivePathPrefixes: ["/ruolo/tributi/solleciti", "/ruolo/tributi/registro-avvisi"],
    },
    { href: "/ruolo/tributi/solleciti", icon: DocumentIcon, label: "Invio solleciti", match: "prefix" },
    { href: "/ruolo/tributi/registro-avvisi", icon: DocumentIcon, label: "Notifiche e recupero (STEP)", match: "prefix" },
    { href: "/ruolo/pratiche", icon: FolderIcon, label: "Pratiche e rateizzazioni", match: "prefix" },
    { href: "/ruolo/morosi", icon: SearchIcon, label: "Avvisi morosi", match: "prefix" },
    { href: "/ruolo/raccomandate", icon: DocumentIcon, label: "Raccomandate", match: "prefix" },
    { href: "/ruolo/scarichi", icon: FolderIcon, label: "Scarichi — Riparti e avvisi", match: "prefix" },
    { href: "/ruolo/particelle", icon: FolderIcon, label: "Storico e recupero particelle", match: "prefix" },
    {
      href: "/ruolo/calcolo-gaia", aliases: ["/ruolo/controlli-capacitas"], icon: SearchIcon,
      label: "Calcolo e scostamenti", match: "prefix",
    },
    { href: "/ruolo/stats", icon: SearchIcon, label: "Statistiche", match: "prefix" },
  ] },
  { label: "Gestione", items: [{ href: "/ruolo/import", icon: RefreshIcon, label: "Storico workflow", match: "prefix" }] },
];
