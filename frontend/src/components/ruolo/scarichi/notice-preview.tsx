"use client";

import { useEffect, useState, type ReactNode } from "react";

import { readScarichiPdf } from "@/lib/ruolo-scarichi-api";
import type { NoticeReview, ScarichiNotice } from "@/types/ruolo-scarichi";
import { NoticeHolder } from "./holder";
import { CheckList } from "./notice-checks";
import { PecPreview } from "./pec-preview";
import { ErrorNote, euro, message, statusLabel } from "./shared";

const CLASSES = { comune: "Comune", ente: "Altro ente", privato: "Privato" };

function usePdf(token: string, id: string) {
  const [pdf, setPdf] = useState<{ url: string | null; error: string | null }>({ url: null, error: null });
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    setPdf({ url: null, error: null });
    readScarichiPdf(token, `/notices/${id}/pdf`).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setPdf({ url, error: null });
    }).catch((failure) => { if (active) setPdf({ url: null, error: message(failure) }); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [token, id]);
  return pdf;
}

/** Escape closes it and the page behind stays still, as in the other GAIA dialogs. */
export function useDialog(onClose: () => void) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", close);
    };
  }, [onClose]);
}

type Props = { token: string; notices: ScarichiNotice[]; id: string; onSelect: (id: string) => void; onClose: () => void; canApprove?: boolean };

/** The notice as it is printed, next to what the operator should know about the payer. */
export function NoticePreview({ token, notices, id, onSelect, onClose, canApprove = false }: Props) {
  const index = notices.findIndex((item) => item.id === id);
  const notice = notices[index];
  const pdf = usePdf(token, id);
  useDialog(onClose);
  return <div className="fixed inset-0 z-[70] !mt-0 flex items-center justify-center bg-black/45 p-2 sm:p-4">
    <div role="dialog" aria-modal="true" aria-label={`Anteprima avviso ${notice.name}`} className="flex h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-[22px] border border-gray-200 bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">{notice.name}</h2>
          <p className="text-sm text-slate-600">{notice.tax_code} · {statusLabel(notice.status)}{notice.notice_number && ` n. ${notice.notice_number}`}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary" disabled={index === 0} onClick={() => onSelect(notices[index - 1].id)}>Precedente</button>
          <span className="text-sm text-slate-600">{index + 1} di {notices.length}</span>
          <button type="button" className="btn-secondary" disabled={index === notices.length - 1} onClick={() => onSelect(notices[index + 1].id)}>Successivo</button>
          <button type="button" className="btn-primary" autoFocus onClick={onClose}>Chiudi</button>
        </div>
      </header>
      <NoticeBody token={token} notice={notice} pdf={pdf} canApprove={canApprove} />
    </div>
  </div>;
}

type BodyProps = { token: string; notice: ScarichiNotice; pdf: ReturnType<typeof usePdf>; canApprove: boolean };

/** The printed notice, or for approvers the PEC it would leave with. */
function NoticeBody({ token, notice, pdf, canApprove }: BodyProps) {
  const [tab, setTab] = useState<"notice" | "pec">("notice");
  const shown = canApprove ? tab : "notice";
  return <>
    {canApprove && <div role="tablist" aria-label="Viste dell'avviso" className="flex gap-2 border-b border-gray-100 px-5 py-2">
      <button type="button" role="tab" aria-selected={shown === "notice"} className={shown === "notice" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("notice")}>Avviso</button>
      <button type="button" role="tab" aria-selected={shown === "pec"} className={shown === "pec" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("pec")}>Anteprima PEC</button>
    </div>}
    {shown === "pec" ? <PecPreview key={notice.id} token={token} noticeId={notice.id} /> : <NoticeFacts notice={notice} pdf={pdf} />}
  </>;
}

function NoticeFacts({ notice, pdf }: { notice: ScarichiNotice; pdf: ReturnType<typeof usePdf> }) {
  return <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
    <div className="min-h-[60vh] flex-1 bg-[#f4f7f5] p-2 lg:min-h-0">
      <ErrorNote error={pdf.error} />
      {!pdf.url && !pdf.error && <p role="status" className="p-4 text-sm">Caricamento dell&apos;avviso...</p>}
      {pdf.url && <iframe src={`${pdf.url}#navpanes=0`} title={`Avviso ${notice.name}`} className="h-[60vh] w-full rounded-xl border border-gray-200 bg-white lg:h-full" />}
    </div>
    <aside aria-label="Informazioni sul contribuente" className="space-y-4 p-4 lg:w-96 lg:overflow-auto">
      <section className="space-y-2"><h3 className="text-sm font-semibold">Da controllare</h3><CheckList notice={notice} /></section>
      {notice.recipient_name && <section className="space-y-1 text-sm"><h3 className="font-semibold">Destinatario intestatario</h3>
        <NoticeHolder name={notice.recipient_name} qualification={notice.qualification} />
        <p>CF {notice.recipient_tax_code} · PEC in Utenze: {notice.review?.recipient_pec ?? "nessuna"}</p>
      </section>}
      {notice.review && <PayerFacts review={notice.review} />}
      <section className="space-y-1 text-sm"><h3 className="font-semibold">Importi</h3>
        {notice.positions.map((row) => <p key={row.year} className="flex justify-between"><span>{row.year}</span><span>{euro(row.amount)}</span></p>)}
        <p className="flex justify-between border-t border-slate-200 pt-1 font-semibold"><span>Totale</span><span>{euro(notice.total)}</span></p>
      </section>
      <p className="text-xs text-slate-500">Dove si corregge: in Riparto e dati → Annualità → {notice.positions.at(-1)?.year}, PEC, provincia, intestazione e allegati nella scheda Invii, indirizzo e sospensioni nella scheda Contribuenti. La classe si sceglie in Riparto, il testo in Prepara nuovi avvisi. Serve il permesso di approvazione.</p>
    </aside>
  </div>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words">{children || "—"}</dd></div>;
}

function PayerFacts({ review }: { review: NoticeReview }) {
  return <section className="space-y-2 text-sm"><h3 className="font-semibold">Contribuente</h3>
    <dl className="space-y-2">
      <Fact label="Classe">{review.category && CLASSES[review.category]}</Fact>
      <Fact label="PEC per l'invio (Excel)">{review.pec}</Fact>
      <Fact label="PEC in Utenze">{review.utenze_pec}</Fact>
      <Fact label="Email in Utenze">{review.utenze_email}</Fact>
      <Fact label="Indirizzo sull'avviso">{review.address}</Fact>
    </dl>
    {review.subject_id && <a className="underline" href={`/utenze/${review.subject_id}`} target="_blank" rel="noreferrer">Apri la scheda in Utenze</a>}
  </section>;
}
