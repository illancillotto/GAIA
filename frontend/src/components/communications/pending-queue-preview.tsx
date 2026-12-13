import type { Channel } from "@/types/communications";

type PendingJob = {
  id: string;
  kind: string;
  created_at: string;
  account: string;
  channel: Channel;
  notice_number: string | null;
  recipient: string | null;
};

export type PendingPreview = { total: number; dispatches: number; items: PendingJob[] };

const operations: Record<string, string> = {
  dispatch_pec: "Invio PEC",
  dispatch_email: "Invio email",
  reconcile_pec: "Acquisizione ricevute PEC",
  reconcile_email: "Acquisizione ricevute email",
  archive_sent: "Archiviazione in Inviati",
  receipt_folders: "Acquisizione sottocartelle ricevute",
  test: "Test SMTP e IMAP",
};

const queueTime = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Rome",
});

export function PendingQueuePreview({ preview }: { preview: PendingPreview }) {
  if (preview.total === 0) return <p>Nessuna operazione in attesa.</p>;
  return (
    <details className="rounded-xl border border-slate-200">
      <summary className="cursor-pointer px-4 py-3 font-semibold">
        Anteprima coda · Spedizioni: {preview.dispatches} · Operazioni di servizio: {preview.total - preview.dispatches}
      </summary>
      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full text-left text-sm">
          <caption className="pb-2 text-left">In ordine di accodamento · {preview.items.length} di {preview.total} operazioni</caption>
          <thead><tr>
            <th>Accodato il</th><th>Operazione</th><th>Account</th><th>Avviso</th><th>Destinatario</th>
          </tr></thead>
          <tbody>{preview.items.map((job) => (
            <tr className="border-t" key={job.id}>
              <td className="whitespace-nowrap py-2 pr-3"><time dateTime={job.created_at}>{queueTime.format(new Date(job.created_at))}</time></td>
              <td className="pr-3">{operations[job.kind] ?? job.kind}</td>
              <td className="pr-3">{job.account} · {job.channel}</td>
              <td className="pr-3">{job.notice_number ?? "—"}</td>
              <td>{job.recipient ?? "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  );
}
