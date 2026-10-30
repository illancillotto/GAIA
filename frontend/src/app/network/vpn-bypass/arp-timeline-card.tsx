import { Badge } from "@/components/ui/badge";
import type { NetworkArpTimelineItem } from "@/types/api";

function suspiciousReasonLabel(reason: string) {
  const labels: Record<string, string> = {
    same_ip_multiple_macs: "Stesso IP con MAC multipli",
    same_mac_multiple_ips: "Stesso MAC su IP multipli",
    rapid_reappearances: "Ricomparse rapide",
  };
  return labels[reason] || reason;
}

export function ArpTimelineCard({ item }: { item: NetworkArpTimelineItem }) {
  return (
    <article className={`rounded-[26px] border p-5 shadow-sm ${item.suspicious_reasons.includes("same_mac_multiple_ips") ? "border-red-200 bg-red-50/40" : "border-[#E6E1C9] bg-[#FFFDF6]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap gap-2">
            {item.device_id !== null
              ? <Badge variant="success">Tracked ARP</Badge>
              : <Badge variant="neutral">Untracked ARP</Badge>}
            {item.suspicious_reasons.map((reason) => (
              <Badge key={`${item.scope_key}-${reason}`} variant="warning">{suspiciousReasonLabel(reason)}</Badge>
            ))}
          </div>
          <p className="mt-3 text-xl font-semibold text-gray-950">{item.resolved_label || item.primary_ip_address || item.scope_key}</p>
          <p className="mt-1 font-mono text-sm text-gray-500">
            {item.primary_ip_address || "IP n/d"} {item.primary_mac_address ? `· ${item.primary_mac_address}` : ""}
          </p>
        </div>
        <div className="grid min-w-[220px] gap-2 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#EEE7CF] bg-white px-3 py-3 text-sm">
            <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Ricomparse rapide</p>
            <p className="mt-2 font-semibold text-gray-950">{item.rapid_reappearances}</p>
          </div>
          <div className="rounded-2xl border border-[#EEE7CF] bg-white px-3 py-3 text-sm">
            <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Osservazioni</p>
            <p className="mt-2 font-semibold text-gray-950">{item.observations_count}</p>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="neutral">{item.online_appearances} online</Badge>
        <Badge variant="neutral">{item.offline_appearances} offline</Badge>
        {item.device_id !== null ? <Badge variant="success">agganciato a device tracciato</Badge> : <Badge variant="warning">richiede correlazione manuale</Badge>}
        {item.suspicious_reasons.includes("same_mac_multiple_ips") ? <Badge variant="danger">priorita alta</Badge> : null}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-[#EEE7CF] bg-white px-3 py-3 text-sm">
          <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">IP distinti</p>
          <p className="mt-2 font-medium text-gray-950">{item.distinct_ip_addresses.join(", ") || "n/d"}</p>
        </div>
        <div className="rounded-2xl border border-[#EEE7CF] bg-white px-3 py-3 text-sm">
          <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">MAC distinti</p>
          <p className="mt-2 font-medium text-gray-950">{item.distinct_mac_addresses.join(", ") || "n/d"}</p>
        </div>
        <div className="rounded-2xl border border-[#EEE7CF] bg-white px-3 py-3 text-sm">
          <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Finestra</p>
          <p className="mt-2 font-medium text-gray-950">
            {new Date(item.first_observed_at).toLocaleString("it-IT")} {"->"} {new Date(item.last_observed_at).toLocaleString("it-IT")}
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {item.observations.map((observation) => (
          <div key={`${item.scope_key}-${observation.scan_id}-${observation.observed_at}`} className="rounded-xl border border-[#F2EBD4] bg-white/80 px-3 py-2.5 text-xs text-gray-700">
            <p className="font-medium text-gray-950">{new Date(observation.observed_at).toLocaleString("it-IT")} · {observation.status}</p>
            <p className="mt-1 font-mono">{observation.ip_address}{observation.mac_address ? ` · ${observation.mac_address}` : ""}</p>
            {observation.hostname ? <p className="mt-1">{observation.hostname}</p> : null}
          </div>
        ))}
      </div>
    </article>
  );
}
