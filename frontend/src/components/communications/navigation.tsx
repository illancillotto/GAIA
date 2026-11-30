import Link from "next/link";
import type { Channel } from "@/types/communications";

const channels = { pec: "Invio PEC", email: "Invio Email" } as const;

function ChannelLinks({ current }: { current?: Channel }) {
  return <>
    {Object.entries(channels).map(([channel, label]) => <Link key={channel} className={current === channel ? "btn-primary" : "btn-secondary"}
      aria-current={current === channel ? "page" : undefined} href={`/ruolo/tributi/solleciti/${channel}`}>{label}</Link>)}
    <a className="btn-secondary" href="/prove-pec">Prove invio PEC</a>
    <a className="btn-secondary" href="/prove-email">Prove invio Email</a>
  </>;
}

export function SollecitiNavigation({ tab, onChange }: { tab: "generati" | "poste"; onChange: (tab: "generati" | "poste") => void }) {
  return <div role="tablist" aria-label="Invio solleciti" className="flex flex-wrap gap-2">
    <button role="tab" aria-selected={tab === "generati"} className={tab === "generati" ? "btn-primary" : "btn-secondary"} onClick={() => onChange("generati")}>Solleciti generati</button>
    <button role="tab" aria-selected={tab === "poste"} className={tab === "poste" ? "btn-primary" : "btn-secondary"} onClick={() => onChange("poste")}>Posta Online</button>
    <ChannelLinks />
  </div>;
}

export function CommunicationsNavigation({ channel }: { channel: Channel }) {
  return <nav aria-label="Invio solleciti" className="flex flex-wrap gap-2">
    <Link className="btn-secondary" href="/ruolo/tributi/solleciti">Solleciti generati</Link>
    <Link className="btn-secondary" href="/ruolo/tributi/solleciti/poste">Posta Online</Link>
    <ChannelLinks current={channel} />
  </nav>;
}
