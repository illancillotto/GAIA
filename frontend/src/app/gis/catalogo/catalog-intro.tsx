const guides = [
  {
    title: "Trova la mappa giusta",
    body: "Scrivi una parola comune oppure scegli Catasto, Rete o Riordino. Cercare non modifica i dati.",
  },
  {
    title: "Usa QGIS senza paura",
    body: "Il pulsante «Apri in QGIS» scarica un file pronto. Le mappe si possono guardare ma non modificare, quindi non puoi fare danni.",
  },
  {
    title: "Segnala un errore",
    body: "Su ogni mappa puoi lasciare una nota o proporre una correzione: una persona autorizzata la controlla. Nulla cambia senza approvazione.",
  },
  {
    title: "Le parole che trovi qui",
    body: "Layer vuol dire mappa. Workspace vuol dire gruppo di mappe. Permesso vuol dire che cosa puoi fare.",
  },
];

export function CatalogHeader({ facts }: { facts: Array<[value: string, label: string]> }) {
  return (
    <header className="pt-2">
      <h2 className="text-2xl font-semibold tracking-tight text-[#17231d]">Catalogo delle mappe</h2>
      <p className="mt-2 max-w-3xl text-base leading-7 text-gray-600">
        Cerca una mappa per guardarla qui in GAIA, lasciare una nota o proporre una correzione.
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
        {facts.map(([value, label]) => (
          <li key={label}>
            <strong className="font-semibold text-[#1D4E35]">{value}</strong> {label}
          </li>
        ))}
      </ul>
    </header>
  );
}

export function CatalogGuide() {
  return (
    <details className="group rounded-[28px] border border-[#d9dfd6] bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <span className="text-lg font-semibold text-gray-950">Serve aiuto? Come funziona il catalogo</span>
        <span className="rounded-full bg-[#EAF3E8] px-4 py-2 text-sm font-semibold text-[#1D4E35] group-open:hidden">
          Apri la guida
        </span>
        <span className="hidden rounded-full bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-600 group-open:inline">
          Chiudi la guida
        </span>
      </summary>
      <dl className="grid gap-x-8 gap-y-5 px-5 pb-6 md:grid-cols-2">
        {guides.map((guide) => (
          <div key={guide.title}>
            <dt className="text-base font-semibold text-gray-950">{guide.title}</dt>
            <dd className="mt-1 text-sm leading-6 text-gray-600">{guide.body}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
