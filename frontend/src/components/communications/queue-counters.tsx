export type QueueCounts = { dispatches: Record<string, number>; service: Record<string, number> };

const dispatchLabels = {
  pending: "In coda", processing: "In elaborazione", submitted: "Trasmesse al provider",
  failed: "Fallite", uncertain: "Esito incerto", cancelled: "Annullate",
};
const serviceLabels = {
  pending: "In attesa", processing: "In corso", done: "Completate", failed: "Fallite", cancelled: "Annullate",
};

function StateCounts({ counts, labels }: { counts: Record<string, number>; labels: Record<string, string> }) {
  return <dl className="flex flex-wrap gap-x-6 gap-y-2">
    {Object.entries(labels).map(([state, label]) => <div key={state}>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-semibold tabular-nums">{counts[state] ?? 0}</dd>
    </div>)}
  </dl>;
}

export function QueueCounters({ counts }: { counts?: QueueCounts }) {
  if (!counts) return <p>Conteggi delle spedizioni non disponibili.</p>;
  return <>
    <section aria-label="Spedizioni PEC ed email" className="space-y-2">
      <h3 className="font-semibold">Spedizioni PEC ed email</h3>
      <StateCounts counts={counts.dispatches} labels={dispatchLabels} />
    </section>
    <details className="rounded-xl border border-slate-200">
      <summary className="cursor-pointer px-4 py-3 font-semibold">Attività di servizio delle caselle</summary>
      <div className="space-y-2 px-4 pb-4">
        <p className="text-sm text-slate-600">Acquisizioni delle ricevute e test SMTP/IMAP.</p>
        <StateCounts counts={counts.service} labels={serviceLabels} />
      </div>
    </details>
  </>;
}
