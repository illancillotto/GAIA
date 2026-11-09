import type { NetworkTrackedSubject } from "@/types/api";

export const RISK_OPTIONS = [
  { value: "", label: "Tutti" },
  { value: "vpn", label: "VPN" },
  { value: "proxy", label: "Proxy" },
  { value: "tor", label: "Tor" },
  { value: "dns", label: "Encrypted DNS" },
] as const;

export const TRACKING_SCOPE_OPTIONS = [
  { value: "all", label: "Tutti" },
  { value: "tracked", label: "Solo tracked" },
  { value: "untracked", label: "Solo untracked" },
] as const;

export const NETWORK_TRACKING_WIKI_HREF =
  "/wiki?q=Aiutami%20a%20fare%20triage%20nel%20modulo%20network%20di%20GAIA%20per%20segnali%20VPN%2C%20proxy%2C%20Tor%20o%20DNS%20cifrato%20mentre%20la%20pagina%20Tracking%20Rete%20e%20in%20costruzione.";

export function tagLabel(tag: string) {
  const labels: Record<string, string> = {
    vpn_suspected: "VPN sospetta",
    proxy_suspected: "Proxy sospetto",
    tor_suspected: "Tor sospetto",
    encrypted_dns: "Encrypted DNS",
    vpn_port: "Porta VPN",
    wireguard_port: "WireGuard",
  };
  return labels[tag] || tag;
}

export function tagTone(tag: string) {
  if (tag === "vpn_suspected" || tag === "proxy_suspected" || tag === "tor_suspected") {
    return "danger";
  }
  if (tag === "encrypted_dns" || tag === "vpn_port" || tag === "wireguard_port") {
    return "warning";
  }
  return "neutral";
}

export function suspiciousCountForRisk(subject: NetworkTrackedSubject, riskFilter: "" | "vpn" | "proxy" | "tor" | "dns") {
  const summary = subject.activity_summary;
  if (!summary) return 0;
  if (riskFilter === "vpn") return summary.vpn_suspected_events;
  if (riskFilter === "proxy") return summary.proxy_suspected_events;
  if (riskFilter === "tor") return summary.tor_suspected_events;
  if (riskFilter === "dns") return summary.encrypted_dns_events;
  return summary.suspicious_events;
}

export function isBypassSignalTag(tag: string) {
  return ["vpn_suspected", "proxy_suspected", "tor_suspected", "encrypted_dns", "vpn_port", "wireguard_port"].includes(tag);
}

export function formatIpWithMacHistory(
  ipAddress: string,
  scanHistory: Array<{ ip_address: string; mac_address: string | null }> | undefined,
) {
  const macs = Array.from(
    new Set(
      (scanHistory ?? [])
        .filter((item) => item.ip_address === ipAddress)
        .map((item) => item.mac_address)
        .filter((value): value is string => Boolean(value)),
    ),
  );
  if (macs.length === 0) {
    return ipAddress;
  }
  const [currentMac, ...legacyMacs] = macs;
  return legacyMacs.length > 0
    ? `${ipAddress} · ${currentMac} (ex ${legacyMacs.join(", ")})`
    : `${ipAddress} · ${currentMac}`;
}

function formatMacHistory(
  ipAddress: string,
  scanHistory: Array<{ ip_address: string; mac_address: string | null }> | undefined,
) {
  const macs = Array.from(
    new Set(
      (scanHistory ?? [])
        .filter((item) => item.ip_address === ipAddress)
        .map((item) => item.mac_address)
        .filter((value): value is string => Boolean(value)),
    ),
  );
  if (macs.length === 0) {
    return null;
  }
  const [currentMac, ...legacyMacs] = macs;
  return legacyMacs.length > 0
    ? `${currentMac} (ex ${legacyMacs.join(", ")})`
    : currentMac;
}

export function subjectAddressLabel(subject: NetworkTrackedSubject) {
  return subject.device_id !== null ? formatIpWithMacHistory(subject.value, subject.scan_history) : subject.value;
}

export function subjectMacLabel(subject: NetworkTrackedSubject) {
  return subject.device_id !== null ? formatMacHistory(subject.value, subject.scan_history) : null;
}

const RISK_COUNTER_FIELDS = [
  { label: "VPN", field: "vpn_suspected_events" },
  { label: "Proxy", field: "proxy_suspected_events" },
  { label: "Tor", field: "tor_suspected_events" },
  { label: "Encrypted DNS", field: "encrypted_dns_events" },
] as const;

export function subjectRiskCounters(subject: NetworkTrackedSubject) {
  const summary = subject.activity_summary;
  return RISK_COUNTER_FIELDS.map(({ label, field }) => ({ label, value: summary?.[field] ?? 0 }));
}

export function formatEventLabel(eventType: string) {
  return eventType
    .split(".")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" / ");
}

export function formatEventTypeParts(eventType: string) {
  const parts = eventType.split(".").filter(Boolean);
  const context = parts[0] ? parts[0].replaceAll("_", " ") : "evento";
  const channel = parts[1] ? parts[1].replaceAll("_", " ") : null;
  const action = parts[2] ? parts[2].replaceAll("_", " ") : null;
  return {
    context: context.charAt(0).toUpperCase() + context.slice(1),
    channel: channel ? channel.charAt(0).toUpperCase() + channel.slice(1) : null,
    action: action ? action.charAt(0).toUpperCase() + action.slice(1) : null,
  };
}

export function describeDestination(event: NonNullable<NetworkTrackedSubject["activity_summary"]>["recent_events"][number]) {
  if (event.url) {
    return {
      title: event.domain || event.url,
      subtitle: `URL completa: ${event.url}`,
    };
  }
  if (event.domain) {
    return {
      title: event.domain,
      subtitle: event.dst_ip ? `Dominio risolto verso ${event.dst_ip}` : "Dominio osservato nel traffico web",
    };
  }
  if (event.dst_device_label) {
    return {
      title: event.dst_device_label,
      subtitle: event.dst_ip ? `Host interno o noto: ${event.dst_ip}` : "Host interno noto",
    };
  }
  if (event.dst_ip) {
    return {
      title: event.dst_ip,
      subtitle: "Destinazione IP osservata nel traffico",
    };
  }
  return {
    title: "n/d",
    subtitle: "Destinazione non presente nell'evento",
  };
}

export function kpiClassName(baseTone: string, value: number) {
  if (value <= 0) {
    return "border-[#E6F0EA] bg-white text-gray-500";
  }
  return baseTone;
}

// Le card KPI con valore di riepilogo e fallback 0; "Regole watchlist" ha un fallback proprio e resta fuori tabella.
export const KPI_CARD_FIELDS = [
  {
    label: "Target sospetti",
    field: "total_subjects",
    tone: "text-rose-700 bg-rose-50 border-rose-100",
    note: "soggetti da verificare",
  },
  {
    label: "Eventi sospetti",
    field: "total_suspicious_events",
    tone: "text-amber-700 bg-amber-50 border-amber-100",
    note: "traffico compatibile con bypass",
  },
  {
    label: "Alert aperti",
    field: "open_alerts",
    tone: "text-fuchsia-700 bg-fuchsia-50 border-fuchsia-100",
    note: "casi già alzati dal sistema",
  },
  {
    label: "Device spariti",
    field: "transient_device_alerts",
    tone: "text-slate-700 bg-slate-100 border-slate-200",
    note: "presenza breve poi offline",
  },
  {
    label: "ARP transienti",
    field: "arp_ephemeral_alerts",
    tone: "text-orange-700 bg-orange-50 border-orange-100",
    note: "host ARP effimeri",
  },
  {
    label: "ARP identity",
    field: "arp_identity_alerts",
    tone: "text-yellow-700 bg-yellow-50 border-yellow-100",
    note: "stesso IP con MAC diversi",
  },
  {
    label: "ARP spoofing",
    field: "arp_spoofing_alerts",
    tone: "text-red-700 bg-red-50 border-red-100",
    note: "stesso MAC su IP multipli",
  },
] as const;
