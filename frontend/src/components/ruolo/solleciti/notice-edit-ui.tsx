import Link from "next/link";
import type { ReactNode } from "react";

const WORKSPACE = "/ruolo/tributi/solleciti";
export const NOTICE_PANEL = "min-w-0 rounded-2xl border border-[#dce4dc] bg-white p-5 shadow-sm";
export const NOTICE_FIELD = "form-control block w-full min-w-0";
const euros = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

export function noticeMoney(amount: string | number) {
  return euros.format(Number(amount));
}

export function NoticePanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className={NOTICE_PANEL} aria-label={title}>
    <h3 className="mb-4 text-base font-semibold text-[#213d33]">{title}</h3>
    <div className="grid gap-4">{children}</div>
  </section>;
}

export function NoticeError({ children }: { children: string }) {
  return <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">{children}</p>;
}

export function NoticeChannelLinks({ number, children }: { number: string; children?: ReactNode }) {
  const links = [["Poste", "poste"], ["PEC", "pec"], ["EMAIL", "email"]];
  return <div className="flex flex-wrap gap-2">
    {links.map(([label, channel]) => <Link key={channel} className="btn-secondary" href={`${WORKSPACE}/${channel}?q=${encodeURIComponent(number)}`}>{label}</Link>)}
    {children}
  </div>;
}
