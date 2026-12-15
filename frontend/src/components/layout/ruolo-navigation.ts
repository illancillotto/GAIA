import {
  AlertTriangleIcon, BellIcon, CalculatorIcon, ChartIcon, ClipboardIcon, ClockIcon, CopyIcon, DocumentIcon,
  FolderIcon, GridIcon, LayersIcon, MailIcon, MapIcon, ReceiptIcon, ShuffleIcon,
} from "@/components/ui/icons";
import type { NavigationSection } from "./navigation";

export const ruoloNavigationSections: NavigationSection[] = [
  { label: "Panoramica", items: [{ href: "/ruolo", icon: GridIcon, label: "Dashboard" }] },
  { label: "Dati", items: [
    { href: "/ruolo/avvisi", icon: DocumentIcon, label: "Avvisi", match: "prefix" },
    {
      href: "/ruolo/crea-avviso", icon: CopyIcon, label: "Crea avviso", match: "prefix",
      inactivePathPrefixes: ["/ruolo/crea-avviso/distretti"],
    },
    { href: "/ruolo/crea-avviso/distretti", icon: ShuffleIcon, label: "Cambi di distretto", match: "prefix" },
    {
      href: "/ruolo/tributi", icon: ReceiptIcon, label: "Tributi", match: "prefix",
      inactivePathPrefixes: ["/ruolo/tributi/solleciti", "/ruolo/tributi/registro-avvisi"],
    },
    { href: "/ruolo/tributi/solleciti", icon: BellIcon, label: "Invio solleciti", match: "prefix" },
    { href: "/ruolo/tributi/registro-avvisi", icon: ClipboardIcon, label: "Notifiche e recupero (STEP)", match: "prefix" },
    { href: "/ruolo/pratiche", icon: FolderIcon, label: "Pratiche e rateizzazioni", match: "prefix" },
    { href: "/ruolo/morosi", icon: AlertTriangleIcon, label: "Avvisi morosi", match: "prefix" },
    { href: "/ruolo/raccomandate", icon: MailIcon, label: "Raccomandate", match: "prefix" },
    { href: "/ruolo/scarichi", icon: LayersIcon, label: "Scarichi — Riparti e avvisi", match: "prefix" },
    { href: "/ruolo/particelle", icon: MapIcon, label: "Storico e recupero particelle", match: "prefix" },
    {
      href: "/ruolo/calcolo-gaia", aliases: ["/ruolo/controlli-capacitas"], icon: CalculatorIcon,
      label: "Calcolo e scostamenti", match: "prefix",
    },
    { href: "/ruolo/stats", icon: ChartIcon, label: "Statistiche", match: "prefix" },
  ] },
  { label: "Gestione", items: [{ href: "/ruolo/import", icon: ClockIcon, label: "Storico workflow", match: "prefix" }] },
];
