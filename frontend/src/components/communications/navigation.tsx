import Link from "next/link";
import type { Channel } from "@/types/communications";

const channels = { pec: "Invio PEC", email: "Invio Email" } as const;

const registerPath = "/ruolo/tributi/solleciti/registro";
const trialLinks = { "/prove-pec": "Prove invio PEC", "/prove-email": "Prove invio Email" };

export function AdminRegisterLinks() {
  return <nav aria-label="Consultazione comunicazioni" className="flex flex-wrap gap-2">
    <Link className="btn-secondary" href="/ruolo/tributi/solleciti/pec">Invio solleciti</Link>
    <Link className="btn-secondary" href={registerPath}>Registro invii e ricevute</Link>
  </nav>;
}

function ChannelLinks({ current }: { current?: Channel }) {
  return <>
    {Object.entries(channels).map(([channel, label]) => <Link key={channel} className={current === channel ? "btn-primary" : "btn-secondary"}
      aria-current={current === channel ? "page" : undefined} href={`/ruolo/tributi/solleciti/${channel}`}>{label}</Link>)}
    <Link className="btn-secondary" href={registerPath}>Registro invii e ricevute</Link>
    {Object.entries(trialLinks).map(([href, label]) => <a key={href} className="btn-secondary" href={href}>{label}</a>)}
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
